import { Inject, Injectable } from '@nestjs/common';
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

export interface AgingBucketsSummary {
  corriente: string;
  days1To30: string;
  days31To60: string;
  days61To90: string;
  over90Days: string;
  totalReceivable: string;
}

@Injectable()
export class AccountingArApUseCase {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(UNIT_OF_WORK_PORT)
    private readonly uow: UnitOfWorkPort,
    @Inject(AUDIT_LOGGER_PORT)
    private readonly auditLogger: AuditLoggerPort,
  ) {}

  // ==========================================================================
  // RF-22: GASTOS OPERATIVOS Y CONTROL DE CAJA MENOR
  // ==========================================================================

  async registerExpense(
    actor: AuthenticatedUser,
    input: {
      branchId: string;
      category: string;
      costType: 'FIJO' | 'VARIABLE';
      thirdPartyTaxId: string;
      thirdPartyName: string;
      supplierInvoiceNum: string;
      sourceFund: 'BANCO' | 'CAJA_MENOR';
      amount: number;
      taxAmount?: number;
      supportFileUrl?: string;
      expenseDate: string;
    },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const expDate = new Date(input.expenseDate);

    // Verificar periodo contable abierto (RF-31)
    const period = await this.prisma.accountingPeriod.findUnique({
      where: {
        year_month: {
          year: expDate.getFullYear(),
          month: expDate.getMonth() + 1,
        },
      },
    });
    if (period?.isClosed) {
      return err(
        domainError(
          'PERIOD_CLOSED',
          `No se pueden registrar gastos en el periodo cerrado ${period.year}-${period.month}.`,
          409,
        ),
      );
    }

    const taxId = input.thirdPartyTaxId.trim().toUpperCase();
    const invNum = input.supplierInvoiceNum.trim().toUpperCase();

    // Validar unicidad de factura del mismo proveedor (RF-22)
    const duplicate = await this.prisma.expense.findUnique({
      where: {
        thirdPartyTaxId_supplierInvoiceNum: {
          thirdPartyTaxId: taxId,
          supplierInvoiceNum: invNum,
        },
      },
    });
    if (duplicate) {
      return err(
        domainError(
          'CONFLICT',
          `La factura '${invNum}' del tercero ${taxId} ya fue registrada en Gastos (RF-22).`,
          409,
        ),
      );
    }

    const expense = await this.prisma.expense.create({
      data: {
        branchId: input.branchId,
        category: input.category.trim().toUpperCase(),
        costType: input.costType,
        thirdPartyTaxId: taxId,
        thirdPartyName: input.thirdPartyName.trim(),
        supplierInvoiceNum: invNum,
        sourceFund: input.sourceFund,
        amount: new Decimal(input.amount).toFixed(4),
        taxAmount: new Decimal(input.taxAmount ?? 0).toFixed(4),
        supportFileUrl: input.supportFileUrl?.trim() ?? null,
        createdBy: actor.userId,
        expenseDate: expDate,
      },
    });

    await this.auditLogger.log({
      userId: actor.userId,
      branchId: input.branchId,
      ipAddress,
      module: 'ACCOUNTING',
      action: 'EXPENSE_REGISTERED',
      entityName: 'Expense',
      entityId: expense.id,
      afterData: {
        category: expense.category,
        costType: expense.costType,
        sourceFund: expense.sourceFund,
        amount: expense.amount.toString(),
      },
    });

    return ok(expense as unknown as Record<string, unknown>);
  }

  async listExpenses(params: {
    branchId?: string;
    costType?: string;
    from?: string;
    to?: string;
  }) {
    return this.prisma.expense.findMany({
      where: {
        ...(params.branchId ? { branchId: params.branchId } : {}),
        ...(params.costType ? { costType: params.costType } : {}),
        ...(params.from || params.to
          ? {
              expenseDate: {
                ...(params.from ? { gte: new Date(params.from) } : {}),
                ...(params.to ? { lte: new Date(params.to) } : {}),
              },
            }
          : {}),
      },
      orderBy: { expenseDate: 'desc' },
      take: 200,
    });
  }

  // ==========================================================================
  // RF-23: CARTERA POR EDADES (CxC) Y BLOQUEO AUTOMÁTICO POR MORA
  // ==========================================================================

  async getAccountsReceivableAging(customerId?: string): Promise<{
    summary: AgingBucketsSummary;
    items: Array<Record<string, unknown>>;
  }> {
    const receivables = await this.prisma.accountReceivable.findMany({
      where: {
        status: { in: ['PENDIENTE', 'PARCIAL', 'VENCIDA'] },
        balanceAmount: { gt: 0 },
        ...(customerId ? { customerId } : {}),
      },
      include: {
        customer: {
          select: {
            id: true,
            taxId: true,
            fullName: true,
            gracePeriodDays: true,
            isBlockedForOverdue: true,
          },
        },
        invoice: { select: { fullNumber: true, issuedAt: true } },
      },
      orderBy: { dueDate: 'asc' },
    });

    const nowMs = Date.now();
    const msPerDay = 1000 * 60 * 60 * 24;

    let corriente = new Decimal(0);
    let d1To30 = new Decimal(0);
    let d31To60 = new Decimal(0);
    let d61To90 = new Decimal(0);
    let over90 = new Decimal(0);

    const items = receivables.map((ar) => {
      const daysOverdue = Math.floor((nowMs - ar.dueDate.getTime()) / msPerDay);
      const bal = new Decimal(ar.balanceAmount.toString());
      let bucket = 'CORRIENTE';

      if (daysOverdue <= 0) {
        corriente = corriente.plus(bal);
      } else if (daysOverdue <= 30) {
        bucket = '1-30';
        d1To30 = d1To30.plus(bal);
      } else if (daysOverdue <= 60) {
        bucket = '31-60';
        d31To60 = d31To60.plus(bal);
      } else if (daysOverdue <= 90) {
        bucket = '61-90';
        d61To90 = d61To90.plus(bal);
      } else {
        bucket = '>90';
        over90 = over90.plus(bal);
      }

      return {
        accountReceivableId: ar.id,
        invoiceNumber: ar.invoice.fullNumber,
        issuedAt: ar.invoice.issuedAt.toISOString(),
        dueDate: ar.dueDate.toISOString(),
        daysOverdue: Math.max(0, daysOverdue),
        agingBucket: bucket,
        originalAmount: ar.originalAmount.toString(),
        balanceAmount: ar.balanceAmount.toString(),
        customer: ar.customer,
      };
    });

    const total = corriente.plus(d1To30).plus(d31To60).plus(d61To90).plus(over90);

    return {
      summary: {
        corriente: corriente.toFixed(4),
        days1To30: d1To30.toFixed(4),
        days31To60: d31To60.toFixed(4),
        days61To90: d61To90.toFixed(4),
        over90Days: over90.toFixed(4),
        totalReceivable: total.toFixed(4),
      },
      items,
    };
  }

  /**
   * Sincroniza el estado `VENCIDA` en CxC y bloquea en POS a clientes con mora > días de gracia (RF-23).
   */
  async syncOverdueCustomerBlocks(actor: AuthenticatedUser, ipAddress?: string) {
    const customers = await this.prisma.customer.findMany({
      where: { isActive: true },
      include: {
        accountsReceivable: {
          where: {
            status: { in: ['PENDIENTE', 'PARCIAL', 'VENCIDA'] },
            balanceAmount: { gt: 0 },
          },
        },
      },
    });

    const blockedIds: string[] = [];
    const nowMs = Date.now();
    const msPerDay = 1000 * 60 * 60 * 24;

    for (const c of customers) {
      let hasOverdueBeyondGrace = false;
      for (const ar of c.accountsReceivable) {
        const overdueDays = Math.floor((nowMs - ar.dueDate.getTime()) / msPerDay);
        if (overdueDays > 0 && ar.status !== 'VENCIDA') {
          await this.prisma.accountReceivable.update({
            where: { id: ar.id },
            data: { status: 'VENCIDA' },
          });
        }
        if (overdueDays > c.gracePeriodDays) {
          hasOverdueBeyondGrace = true;
        }
      }

      if (hasOverdueBeyondGrace && !c.isBlockedForOverdue) {
        await this.prisma.customer.update({
          where: { id: c.id },
          data: { isBlockedForOverdue: true },
        });
        blockedIds.push(c.id);
      }
    }

    await this.auditLogger.log({
      userId: actor.userId,
      branchId: actor.branchId,
      ipAddress,
      module: 'ACCOUNTING',
      action: 'OVERDUE_CUSTOMER_BLOCKS_SYNCED',
      entityName: 'Customer',
      entityId: 'BATCH',
      afterData: { newlyBlockedCount: blockedIds.length, blockedIds },
    });

    return { newlyBlockedCount: blockedIds.length, blockedCustomerIds: blockedIds };
  }

  // ==========================================================================
  // RF-24: CUENTAS POR PAGAR (CxP) Y FLUJO DE CAJA PROYECTADO
  // ==========================================================================

  async listAccountsPayable(supplierId?: string) {
    const payables = await this.prisma.accountPayable.findMany({
      where: {
        status: { in: ['PENDIENTE', 'PARCIAL'] },
        balanceAmount: { gt: 0 },
        ...(supplierId ? { supplierId } : {}),
      },
      include: {
        supplier: {
          select: {
            id: true,
            taxId: true,
            businessName: true,
            earlyPayDiscount: true,
          },
        },
      },
      orderBy: { dueDate: 'asc' },
    });

    const now = new Date();
    return payables.map((ap) => {
      const earlyDiscountAvailable =
        ap.earlyPayDeadline !== null &&
        ap.earlyPayDeadline >= now &&
        new Decimal(ap.supplier.earlyPayDiscount.toString()).gt(0);

      const potentialDiscount = earlyDiscountAvailable
        ? new Decimal(ap.balanceAmount.toString())
            .times(new Decimal(ap.supplier.earlyPayDiscount.toString()))
            .dividedBy(100)
        : new Decimal(0);

      return {
        ...ap,
        originalAmount: ap.originalAmount.toString(),
        balanceAmount: ap.balanceAmount.toString(),
        earlyDiscountAvailable,
        potentialEarlyPaySavings: potentialDiscount.toFixed(4),
      };
    });
  }

  async payAccountPayable(
    actor: AuthenticatedUser,
    accountPayableId: string,
    input: {
      paymentAmount: number;
      applyEarlyPayDiscount?: boolean;
      paymentReference: string;
    },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const ap = await this.prisma.accountPayable.findUnique({
      where: { id: accountPayableId },
      include: { supplier: true },
    });

    if (!ap) {
      return err(domainError('NOT_FOUND', 'Cuenta por pagar no encontrada.', 404));
    }
    if (ap.status === 'PAGADA') {
      return err(domainError('CONFLICT', 'Esta cuenta por pagar ya fue cancelada.', 409));
    }

    const currentBal = new Decimal(ap.balanceAmount.toString());
    const payAmt = new Decimal(input.paymentAmount);
    if (payAmt.lte(0) || payAmt.gt(currentBal)) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          `El monto a pagar (${payAmt.toFixed(2)}) debe estar entre 0 y el saldo actual (${currentBal.toFixed(2)}).`,
          400,
        ),
      );
    }

    let discountTaken = new Decimal(0);
    if (
      input.applyEarlyPayDiscount &&
      new Decimal(ap.supplier.earlyPayDiscount.toString()).gt(0)
    ) {
      discountTaken = payAmt
        .times(new Decimal(ap.supplier.earlyPayDiscount.toString()))
        .dividedBy(100);
    }

    const nextBal = currentBal.minus(payAmt);
    const nextStatus = nextBal.lte(0) ? 'PAGADA' : 'PARCIAL';

    const updated = await this.uow.runInTransaction(async (tx) => {
      const u = await tx.accountPayable.update({
        where: { id: ap.id },
        data: {
          balanceAmount: nextBal.toFixed(4),
          status: nextStatus,
        },
      });

      await this.auditLogger.log(
        {
          userId: actor.userId,
          branchId: actor.branchId,
          ipAddress,
          module: 'ACCOUNTING',
          action: 'ACCOUNT_PAYABLE_PAID',
          entityName: 'AccountPayable',
          entityId: ap.id,
          beforeData: { balanceAmount: currentBal.toFixed(4), status: ap.status },
          afterData: {
            paidAmount: payAmt.toFixed(4),
            earlyPayDiscountSaved: discountTaken.toFixed(4),
            netDisbursed: payAmt.minus(discountTaken).toFixed(4),
            remainingBalance: nextBal.toFixed(4),
            paymentReference: input.paymentReference,
            status: nextStatus,
          },
        },
        tx,
      );

      return u;
    });

    return ok({
      accountPayableId: updated.id,
      supplierInvoiceNum: updated.supplierInvoiceNum,
      paidAmount: payAmt.toFixed(4),
      earlyPayDiscountSaved: discountTaken.toFixed(4),
      netBankDisbursed: payAmt.minus(discountTaken).toFixed(4),
      remainingBalance: updated.balanceAmount.toString(),
      status: updated.status,
    });
  }

  /**
   * Proyección de flujo de caja a N días cruzando CxC por vencer vs CxP programadas (RF-24).
   */
  async getProjectedCashFlow(horizonDays = 30) {
    const horizon = Math.min(Math.max(horizonDays, 7), 180);
    const now = new Date();
    const endDate = new Date(now.getTime() + horizon * 24 * 60 * 60 * 1000);

    const [receivables, payables] = await Promise.all([
      this.prisma.accountReceivable.findMany({
        where: {
          status: { in: ['PENDIENTE', 'PARCIAL', 'VENCIDA'] },
          balanceAmount: { gt: 0 },
          dueDate: { lte: endDate },
        },
      }),
      this.prisma.accountPayable.findMany({
        where: {
          status: { in: ['PENDIENTE', 'PARCIAL'] },
          balanceAmount: { gt: 0 },
          dueDate: { lte: endDate },
        },
      }),
    ]);

    const buckets = new Map<
      string,
      { weekStart: string; expectedInflows: Decimal; scheduledOutflows: Decimal }
    >();

    const getWeekKey = (d: Date): string => {
      const ref = d < now ? now : d;
      const diffDays = Math.floor(
        (ref.getTime() - now.getTime()) / (1000 * 60 * 60 * 24),
      );
      const weekIndex = Math.floor(diffDays / 7);
      const start = new Date(now.getTime() + weekIndex * 7 * 24 * 60 * 60 * 1000);
      return start.toISOString().slice(0, 10);
    };

    const ensureBucket = (key: string) => {
      if (!buckets.has(key)) {
        buckets.set(key, {
          weekStart: key,
          expectedInflows: new Decimal(0),
          scheduledOutflows: new Decimal(0),
        });
      }
      return buckets.get(key)!;
    };

    let totalInflows = new Decimal(0);
    let totalOutflows = new Decimal(0);

    for (const ar of receivables) {
      const val = new Decimal(ar.balanceAmount.toString());
      totalInflows = totalInflows.plus(val);
      ensureBucket(getWeekKey(ar.dueDate)).expectedInflows = ensureBucket(
        getWeekKey(ar.dueDate),
      ).expectedInflows.plus(val);
    }

    for (const ap of payables) {
      const val = new Decimal(ap.balanceAmount.toString());
      totalOutflows = totalOutflows.plus(val);
      ensureBucket(getWeekKey(ap.dueDate)).scheduledOutflows = ensureBucket(
        getWeekKey(ap.dueDate),
      ).scheduledOutflows.plus(val);
    }

    const weeklyProjection = Array.from(buckets.values())
      .sort((a, b) => a.weekStart.localeCompare(b.weekStart))
      .map((w) => ({
        weekStart: w.weekStart,
        expectedInflows: w.expectedInflows.toFixed(4),
        scheduledOutflows: w.scheduledOutflows.toFixed(4),
        netWeeklyCashFlow: w.expectedInflows
          .minus(w.scheduledOutflows)
          .toFixed(4),
      }));

    return {
      horizonDays: horizon,
      generatedAt: now.toISOString(),
      totalExpectedInflows: totalInflows.toFixed(4),
      totalScheduledOutflows: totalOutflows.toFixed(4),
      netProjectedLiquidity: totalInflows.minus(totalOutflows).toFixed(4),
      weeklyProjection,
    };
  }
}