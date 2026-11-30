import { Inject, Injectable } from '@nestjs/common';
import {
  CommissionBasis,
  InvoiceStatus,
  PaymentMethod,
  PayrollStatus,
} from '@prisma/client';
import {
  AUDIT_LOGGER_PORT,
  AuditLoggerPort,
  UNIT_OF_WORK_PORT,
  UnitOfWorkPort,
} from '../../../shared/application/ports';
import { Decimal } from '../../../shared/domain/decimal';
import { DomainError, domainError } from '../../../shared/domain/domain-error';
import { err, ok, Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { AuthenticatedUser } from '../../security/domain/auth.types';

export interface CommissionInvoiceDetail {
  invoiceId: string;
  fullNumber: string;
  issuedAt: string;
  commissionableBase: string;
  creditNotesDeducted: string;
  netCommissionableBase: string;
  commissionAmount: string;
}

export interface CommissionStatement {
  employeeId: string;
  fullName: string;
  basis: CommissionBasis;
  commissionRatePct: string;
  periodStart: string;
  periodEnd: string;
  grossCommissionableBase: string;
  creditNotesTotal: string;
  netCommissionAmount: string;
  details: CommissionInvoiceDetail[];
}

@Injectable()
export class PayrollUseCase {
  // Referencia legal estándar laboral Colombia: 4% salud + 4% pensión y tope máx 50% deducciones
  private static readonly DEFAULT_LEGAL_DEDUCTION_PCT = new Decimal(8);
  private static readonly MAX_DEDUCTION_RATIO_PCT = new Decimal(50);
  private static readonly OVERTIME_SURCHARGE_MULTIPLIER = new Decimal('1.25');

  constructor(
    private readonly prisma: PrismaService,
    @Inject(UNIT_OF_WORK_PORT)
    private readonly uow: UnitOfWorkPort,
    @Inject(AUDIT_LOGGER_PORT)
    private readonly auditLogger: AuditLoggerPort,
  ) {}

  // ==========================================================================
  // RF-25: MAESTRO DE PERSONAL, ASISTENCIA Y PRÉSTAMOS
  // ==========================================================================

  async createEmployee(
    actor: AuthenticatedUser,
    input: {
      branchId: string;
      userId?: string;
      documentNumber: string;
      fullName: string;
      position: string;
      contractType: string;
      baseSalary: number;
      commissionBasis?: CommissionBasis;
      commissionRate?: number;
      hiredAt: string;
    },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const doc = input.documentNumber.trim().toUpperCase();
    const existing = await this.prisma.employee.findUnique({
      where: { documentNumber: doc },
    });
    if (existing) {
      return err(
        domainError(
          'CONFLICT',
          `Ya existe un empleado con documento ${doc}.`,
          409,
        ),
      );
    }

    if (input.userId) {
      const linked = await this.prisma.employee.findUnique({
        where: { userId: input.userId },
      });
      if (linked) {
        return err(
          domainError(
            'CONFLICT',
            'El usuario indicado ya está vinculado a otra ficha de empleado.',
            409,
          ),
        );
      }
    }

    const employee = await this.prisma.employee.create({
      data: {
        branchId: input.branchId,
        userId: input.userId ?? null,
        documentNumber: doc,
        fullName: input.fullName.trim(),
        position: input.position.trim(),
        contractType: input.contractType.trim().toUpperCase(),
        baseSalary: new Decimal(input.baseSalary).toFixed(4),
        commissionBasis: input.commissionBasis ?? CommissionBasis.VENTA_RECAUDADA,
        commissionRate: new Decimal(input.commissionRate ?? 0).toFixed(2),
        hiredAt: new Date(input.hiredAt),
      },
    });

    await this.auditLogger.log({
      userId: actor.userId,
      branchId: actor.branchId,
      ipAddress,
      module: 'PAYROLL',
      action: 'EMPLOYEE_CREATED',
      entityName: 'Employee',
      entityId: employee.id,
      afterData: {
        documentNumber: employee.documentNumber,
        position: employee.position,
        commissionBasis: employee.commissionBasis,
      },
    });

    return ok(employee as unknown as Record<string, unknown>);
  }

  async listEmployees(actor: AuthenticatedUser, branchId?: string) {
    // Segregación RBAC (*): roles operativos solo consultan su propia ficha
    const isRestrictedOwnOnly = actor.permissions.some(
      (p) => p.resource === 'payroll.management' && p.action === 'L' && p.ownRecordsOnly,
    );

    return this.prisma.employee.findMany({
      where: {
        ...(isRestrictedOwnOnly ? { userId: actor.userId } : {}),
        ...(branchId ? { branchId } : {}),
      },
      include: {
        branch: { select: { code: true, name: true } },
        loans: { where: { isActive: true } },
      },
      orderBy: { fullName: 'asc' },
    });
  }

  async recordAttendance(
    actor: AuthenticatedUser,
    input: {
      employeeId: string;
      workDate: string;
      clockIn: string;
      clockOut?: string;
      overtimeHours?: number;
      noveltyType?: 'PERMISO' | 'INCAPACIDAD' | 'VACACIONES';
    },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const employee = await this.prisma.employee.findUnique({
      where: { id: input.employeeId },
    });
    if (!employee || !employee.isActive) {
      return err(domainError('NOT_FOUND', 'Empleado no encontrado o inactivo.', 404));
    }

    const clockInDate = new Date(input.clockIn);
    const clockOutDate = input.clockOut ? new Date(input.clockOut) : null;

    if (clockOutDate && clockOutDate <= clockInDate) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          'La hora de salida debe ser posterior a la hora de entrada.',
          400,
        ),
      );
    }

    // Cálculo automático de horas extras si supera jornada ordinaria de 8h y no se pasó manual
    let overtime = new Decimal(input.overtimeHours ?? 0);
    if (input.overtimeHours === undefined && clockOutDate) {
      const workedHours = new Decimal(
        (clockOutDate.getTime() - clockInDate.getTime()) / (1000 * 60 * 60),
      );
      if (workedHours.gt(8)) {
        overtime = workedHours.minus(8);
      }
    }

    const record = await this.prisma.attendanceRecord.create({
      data: {
        employeeId: employee.id,
        workDate: new Date(input.workDate),
        clockIn: clockInDate,
        clockOut: clockOutDate,
        overtimeHours: overtime.toFixed(2),
        noveltyType: input.noveltyType ?? null,
      },
    });

    await this.auditLogger.log({
      userId: actor.userId,
      branchId: actor.branchId,
      ipAddress,
      module: 'PAYROLL',
      action: 'ATTENDANCE_RECORDED',
      entityName: 'AttendanceRecord',
      entityId: record.id,
      afterData: {
        employeeId: employee.id,
        workDate: input.workDate,
        overtimeHours: record.overtimeHours.toString(),
        noveltyType: record.noveltyType,
      },
    });

    return ok(record as unknown as Record<string, unknown>);
  }

  async createEmployeeLoan(
    actor: AuthenticatedUser,
    input: {
      employeeId: string;
      totalAmount: number;
      installmentValue: number;
      reason: string;
    },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const employee = await this.prisma.employee.findUnique({
      where: { id: input.employeeId },
    });
    if (!employee || !employee.isActive) {
      return err(domainError('NOT_FOUND', 'Empleado no encontrado o inactivo.', 404));
    }

    const total = new Decimal(input.totalAmount);
    const installment = new Decimal(input.installmentValue);
    if (total.lte(0) || installment.lte(0) || installment.gt(total)) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          'El valor de la cuota debe ser positivo y no superar el monto total del préstamo.',
          400,
        ),
      );
    }

    const loan = await this.prisma.employeeLoan.create({
      data: {
        employeeId: employee.id,
        totalAmount: total.toFixed(4),
        remainingAmount: total.toFixed(4),
        installmentValue: installment.toFixed(4),
        reason: input.reason.trim(),
      },
    });

    await this.auditLogger.log({
      userId: actor.userId,
      branchId: actor.branchId,
      ipAddress,
      module: 'PAYROLL',
      action: 'EMPLOYEE_LOAN_CREATED',
      entityName: 'EmployeeLoan',
      entityId: loan.id,
      afterData: {
        employeeId: employee.id,
        totalAmount: loan.totalAmount.toString(),
        installmentValue: loan.installmentValue.toString(),
      },
    });

    return ok(loan as unknown as Record<string, unknown>);
  }

  // ==========================================================================
  // RF-26: MOTOR DE COMISIONES POR VENTAS FACTURADAS O RECAUDADAS NETAS
  // ==========================================================================

  async calculateEmployeeCommissions(
    employeeId: string,
    startDate: Date,
    endDate: Date,
  ): Promise<Result<CommissionStatement, DomainError>> {
    const employee = await this.prisma.employee.findUnique({
      where: { id: employeeId },
    });
    if (!employee) {
      return err(domainError('NOT_FOUND', 'Empleado no encontrado.', 404));
    }

    const ratePct = new Decimal(employee.commissionRate.toString());
    if (!employee.userId || ratePct.lte(0)) {
      return ok({
        employeeId: employee.id,
        fullName: employee.fullName,
        basis: employee.commissionBasis,
        commissionRatePct: ratePct.toFixed(2),
        periodStart: startDate.toISOString(),
        periodEnd: endDate.toISOString(),
        grossCommissionableBase: '0.0000',
        creditNotesTotal: '0.0000',
        netCommissionAmount: '0.0000',
        details: [],
      });
    }

    // Consultar facturas del vendedor válidas en el periodo
    const invoices = await this.prisma.invoice.findMany({
      where: {
        sellerId: employee.userId,
        status: { not: InvoiceStatus.ANULADA_PRE_TRANSMISION },
        issuedAt: { gte: startDate, lte: endDate },
      },
      include: {
        payments: true,
        receivable: true,
        creditNotes: true,
      },
      orderBy: { issuedAt: 'asc' },
    });

    let grossBase = new Decimal(0);
    let totalCreditNotes = new Decimal(0);
    let netCommissionTotal = new Decimal(0);
    const details: CommissionInvoiceDetail[] = [];

    for (const inv of invoices) {
      const invSubtotal = new Decimal(inv.subtotal.toString());
      const invGrand = new Decimal(inv.grandTotal.toString());

      let commissionableBase = invSubtotal;

      if (employee.commissionBasis === CommissionBasis.VENTA_RECAUDADA) {
        // Solo comisiona la fracción efectivamente recaudada (contado + abonos realizados a CxC)
        const nonCreditPaid = inv.payments
          .filter((p) => p.method !== PaymentMethod.CREDITO_INTERNO)
          .reduce((acc, p) => acc.plus(new Decimal(p.amount.toString())), new Decimal(0));

        const arCollected = inv.receivable
          ? new Decimal(inv.receivable.originalAmount.toString()).minus(
              new Decimal(inv.receivable.balanceAmount.toString()),
            )
          : new Decimal(0);

        const totalCollected = nonCreditPaid.plus(arCollected);
        const collectedRatio = invGrand.gt(0)
          ? Decimal.min(1, totalCollected.dividedBy(invGrand))
          : new Decimal(0);

        commissionableBase = invSubtotal.times(collectedRatio);
      }

      // Descontar automáticamente Notas Crédito asociadas a la factura (RF-26)
      const cnDeducted = inv.creditNotes.reduce(
        (acc, cn) => acc.plus(new Decimal(cn.totalAmount.toString())),
        new Decimal(0),
      );
      const netBase = Decimal.max(0, commissionableBase.minus(cnDeducted));
      const commissionAmt = netBase.times(ratePct).dividedBy(100);

      grossBase = grossBase.plus(commissionableBase);
      totalCreditNotes = totalCreditNotes.plus(cnDeducted);
      netCommissionTotal = netCommissionTotal.plus(commissionAmt);

      details.push({
        invoiceId: inv.id,
        fullNumber: inv.fullNumber,
        issuedAt: inv.issuedAt.toISOString(),
        commissionableBase: commissionableBase.toFixed(4),
        creditNotesDeducted: cnDeducted.toFixed(4),
        netCommissionableBase: netBase.toFixed(4),
        commissionAmount: commissionAmt.toFixed(4),
      });
    }

    return ok({
      employeeId: employee.id,
      fullName: employee.fullName,
      basis: employee.commissionBasis,
      commissionRatePct: ratePct.toFixed(2),
      periodStart: startDate.toISOString(),
      periodEnd: endDate.toISOString(),
      grossCommissionableBase: grossBase.toFixed(4),
      creditNotesTotal: totalCreditNotes.toFixed(4),
      netCommissionAmount: netCommissionTotal.toFixed(4),
      details,
    });
  }

  // ==========================================================================
  // RF-27: PRE-NÓMINA, TOPES LEGALES, AMORTIZACIÓN DE PRÉSTAMOS Y CIERRE
  // ==========================================================================

  async generatePrePayroll(
    actor: AuthenticatedUser,
    input: {
      code: string;
      startDate: string;
      endDate: string;
      prorationFactor?: number; // ej. 0.5 para quincena, 1 para mensual
    },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const code = input.code.trim().toUpperCase();
    const start = new Date(input.startDate);
    const end = new Date(input.endDate);

    if (end <= start) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          'La fecha fin del periodo de nómina debe ser posterior a la fecha inicio.',
          400,
        ),
      );
    }

    const exists = await this.prisma.payrollPeriod.findUnique({ where: { code } });
    if (exists) {
      return err(
        domainError('CONFLICT', `El periodo de nómina ${code} ya existe.`, 409),
      );
    }

    const employees = await this.prisma.employee.findMany({
      where: { isActive: true },
      include: {
        attendance: {
          where: { workDate: { gte: start, lte: end } },
        },
        loans: {
          where: { isActive: true, remainingAmount: { gt: 0 } },
        },
      },
    });

    const proration = new Decimal(input.prorationFactor ?? 1);

    const preparedSlips: Array<{
      employeeId: string;
      baseEarned: Decimal;
      overtimeEarned: Decimal;
      commissionsNet: Decimal;
      legalDeductions: Decimal;
      loanDeductions: Decimal;
      otherDeductions: Decimal;
      netPay: Decimal;
    }> = [];

    for (const emp of employees) {
      const monthlySalary = new Decimal(emp.baseSalary.toString());
      const baseEarned = monthlySalary.times(proration);

      // Valor hora ordinaria = salario mensual / 240 horas
      const hourlyRate = monthlySalary.dividedBy(240);
      const totalOvertimeHours = emp.attendance.reduce(
        (acc, a) => acc.plus(new Decimal(a.overtimeHours.toString())),
        new Decimal(0),
      );
      const overtimeEarned = totalOvertimeHours
        .times(hourlyRate)
        .times(PayrollUseCase.OVERTIME_SURCHARGE_MULTIPLIER);

      const commRes = await this.calculateEmployeeCommissions(emp.id, start, end);
      const commissionsNet = commRes.isOk
        ? new Decimal(commRes.value.netCommissionAmount)
        : new Decimal(0);

      const totalEarned = baseEarned.plus(overtimeEarned).plus(commissionsNet);
      const legalDeductions = totalEarned
        .times(PayrollUseCase.DEFAULT_LEGAL_DEDUCTION_PCT)
        .dividedBy(100);

      // Cuotas de préstamos internos respetando tope legal máximo del 50% del devengado (RF-27)
      const plannedLoanDeduction = emp.loans.reduce(
        (acc, loan) =>
          acc.plus(
            Decimal.min(
              new Decimal(loan.installmentValue.toString()),
              new Decimal(loan.remainingAmount.toString()),
            ),
          ),
        new Decimal(0),
      );

      const maxTotalDeductions = totalEarned
        .times(PayrollUseCase.MAX_DEDUCTION_RATIO_PCT)
        .dividedBy(100);
      const availableForLoans = Decimal.max(
        0,
        maxTotalDeductions.minus(legalDeductions),
      );
      const loanDeductions = Decimal.min(plannedLoanDeduction, availableForLoans);

      const netPay = totalEarned.minus(legalDeductions).minus(loanDeductions);

      preparedSlips.push({
        employeeId: emp.id,
        baseEarned,
        overtimeEarned,
        commissionsNet,
        legalDeductions,
        loanDeductions,
        otherDeductions: new Decimal(0),
        netPay,
      });
    }

    const period = await this.uow.runInTransaction(async (tx) => {
      const p = await tx.payrollPeriod.create({
        data: {
          code,
          startDate: start,
          endDate: end,
          status: PayrollStatus.PRE_NOMINA,
          slips: {
            create: preparedSlips.map((s) => ({
              employeeId: s.employeeId,
              baseEarned: s.baseEarned.toFixed(4),
              overtimeEarned: s.overtimeEarned.toFixed(4),
              commissionsNet: s.commissionsNet.toFixed(4),
              legalDeductions: s.legalDeductions.toFixed(4),
              loanDeductions: s.loanDeductions.toFixed(4),
              otherDeductions: s.otherDeductions.toFixed(4),
              netPay: s.netPay.toFixed(4),
            })),
          },
        },
        include: {
          slips: {
            include: {
              employee: { select: { documentNumber: true, fullName: true, position: true } },
            },
          },
        },
      });

      await this.auditLogger.log(
        {
          userId: actor.userId,
          branchId: actor.branchId,
          ipAddress,
          module: 'PAYROLL',
          action: 'PRE_PAYROLL_GENERATED',
          entityName: 'PayrollPeriod',
          entityId: p.id,
          afterData: { code: p.code, employeesCount: p.slips.length },
        },
        tx,
      );

      return p;
    });

    return ok(period as unknown as Record<string, unknown>);
  }

  /**
   * Permite editar descuentos autorizados (ej. faltantes de caja comprobados) antes de cerrar (RF-27).
   */
  async updatePrePayrollSlip(
    actor: AuthenticatedUser,
    slipId: string,
    input: { otherDeductions: number; overtimeEarned?: number },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const slip = await this.prisma.payrollSlip.findUnique({
      where: { id: slipId },
      include: { period: true },
    });

    if (!slip) {
      return err(domainError('NOT_FOUND', 'Desprendible de nómina no encontrado.', 404));
    }
    if (slip.period.status !== PayrollStatus.PRE_NOMINA) {
      return err(
        domainError(
          'CONFLICT',
          'No se puede modificar un desprendible de un periodo de nómina ya cerrado.',
          409,
        ),
      );
    }

    const base = new Decimal(slip.baseEarned.toString());
    const overtime =
      input.overtimeEarned !== undefined
        ? new Decimal(input.overtimeEarned)
        : new Decimal(slip.overtimeEarned.toString());
    const comm = new Decimal(slip.commissionsNet.toString());
    const legal = new Decimal(slip.legalDeductions.toString());
    const loans = new Decimal(slip.loanDeductions.toString());
    const other = new Decimal(input.otherDeductions);

    const totalEarned = base.plus(overtime).plus(comm);
    const totalDeductions = legal.plus(loans).plus(other);
    const maxLegalCap = totalEarned
      .times(PayrollUseCase.MAX_DEDUCTION_RATIO_PCT)
      .dividedBy(100);

    if (totalDeductions.gt(maxLegalCap)) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          `Las deducciones totales (${totalDeductions.toFixed(2)}) superan el tope legal máximo del 50% del devengado (${maxLegalCap.toFixed(2)}).`,
          422,
        ),
      );
    }

    const netPay = totalEarned.minus(totalDeductions);
    const updated = await this.prisma.payrollSlip.update({
      where: { id: slip.id },
      data: {
        overtimeEarned: overtime.toFixed(4),
        otherDeductions: other.toFixed(4),
        netPay: netPay.toFixed(4),
      },
    });

    await this.auditLogger.log({
      userId: actor.userId,
      branchId: actor.branchId,
      ipAddress,
      module: 'PAYROLL',
      action: 'PRE_PAYROLL_SLIP_EDITED',
      entityName: 'PayrollSlip',
      entityId: slip.id,
      beforeData: {
        otherDeductions: slip.otherDeductions.toString(),
        netPay: slip.netPay.toString(),
      },
      afterData: {
        otherDeductions: updated.otherDeductions.toString(),
        netPay: updated.netPay.toString(),
      },
    });

    return ok(updated as unknown as Record<string, unknown>);
  }

  /**
   * Cierre definitivo de nómina (RF-27):
   * - Amortiza préstamos activos de empleados.
   * - Causa automáticamente el gasto total de nómina en el módulo de Egresos (`Expense`).
   * - Genera archivo plano bancario (CSV) para dispersión de pagos.
   */
  async closePayrollPeriod(
    actor: AuthenticatedUser,
    payrollPeriodId: string,
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const period = await this.prisma.payrollPeriod.findUnique({
      where: { id: payrollPeriodId },
      include: {
        slips: {
          include: {
            employee: {
              include: {
                loans: {
                  where: { isActive: true, remainingAmount: { gt: 0 } },
                  orderBy: { createdAt: 'asc' },
                },
              },
            },
          },
        },
      },
    });

    if (!period) {
      return err(domainError('NOT_FOUND', 'Periodo de nómina no encontrado.', 404));
    }
    if (period.status === PayrollStatus.CERRADA) {
      return err(
        domainError('CONFLICT', `El periodo ${period.code} ya se encuentra cerrado.`, 409),
      );
    }

    return this.uow.runInTransaction<Result<Record<string, unknown>, DomainError>>(
      async (tx) => {
        const totalsByBranch = new Map<string, Decimal>();
        const bankCsvLines: string[] = [
          'DOCUMENTO,NOMBRE_COMPLETO,PERIODO,NETO_A_PAGAR',
        ];

        for (const slip of period.slips) {
          // Amortizar cuotas deducidas en préstamos activos (FIFO)
          let remainingLoanPayment = new Decimal(slip.loanDeductions.toString());
          for (const loan of slip.employee.loans) {
            if (remainingLoanPayment.lte(0)) break;
            const loanBal = new Decimal(loan.remainingAmount.toString());
            const applied = Decimal.min(loanBal, remainingLoanPayment);
            const nextLoanBal = loanBal.minus(applied);

            await tx.employeeLoan.update({
              where: { id: loan.id },
              data: {
                remainingAmount: nextLoanBal.toFixed(4),
                isActive: nextLoanBal.gt(0),
              },
            });
            remainingLoanPayment = remainingLoanPayment.minus(applied);
          }

          const grossCost = new Decimal(slip.baseEarned.toString())
            .plus(new Decimal(slip.overtimeEarned.toString()))
            .plus(new Decimal(slip.commissionsNet.toString()));

          const branchPrev =
            totalsByBranch.get(slip.employee.branchId) ?? new Decimal(0);
          totalsByBranch.set(slip.employee.branchId, branchPrev.plus(grossCost));

          bankCsvLines.push(
            `${slip.employee.documentNumber},"${slip.employee.fullName}",${period.code},${new Decimal(slip.netPay.toString()).toFixed(2)}`,
          );
        }

        // Causar automáticamente el gasto de nómina por sucursal en Módulo 5 (Egresos)
        const closedAt = new Date();
        const createdExpenseIds: string[] = [];
        for (const [branchId, totalCost] of totalsByBranch.entries()) {
          if (totalCost.lte(0)) continue;
          const exp = await tx.expense.create({
            data: {
              branchId,
              category: 'NOMINA_Y_COMISIONES',
              costType: 'FIJO',
              thirdPartyTaxId: 'NOMINA-INTERNA',
              thirdPartyName: `Liquidación Nómina ${period.code}`,
              supplierInvoiceNum: `NOM-${period.code}-${branchId.slice(0, 6).toUpperCase()}`,
              sourceFund: 'BANCO',
              amount: totalCost.toFixed(4),
              taxAmount: '0.0000',
              createdBy: actor.userId,
              expenseDate: closedAt,
            },
          });
          createdExpenseIds.push(exp.id);
        }

        await tx.payrollPeriod.update({
          where: { id: period.id },
          data: { status: PayrollStatus.CERRADA, closedAt },
        });

        await this.auditLogger.log(
          {
            userId: actor.userId,
            branchId: actor.branchId,
            ipAddress,
            module: 'PAYROLL',
            action: 'PAYROLL_PERIOD_CLOSED_AND_POSTED',
            entityName: 'PayrollPeriod',
            entityId: period.id,
            afterData: {
              code: period.code,
              slipsCount: period.slips.length,
              createdExpenseIds,
            },
          },
          tx,
        );

        return ok({
          payrollPeriodId: period.id,
          code: period.code,
          status: PayrollStatus.CERRADA,
          closedAt: closedAt.toISOString(),
          employeesPaid: period.slips.length,
          postedExpenseIds: createdExpenseIds,
          bankDispersionFlatFileCsv: bankCsvLines.join('\n'),
        });
      },
    );
  }
}