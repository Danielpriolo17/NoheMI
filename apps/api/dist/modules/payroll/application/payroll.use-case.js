"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var PayrollUseCase_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.PayrollUseCase = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const ports_1 = require("../../../shared/application/ports");
const decimal_1 = require("../../../shared/domain/decimal");
const domain_error_1 = require("../../../shared/domain/domain-error");
const result_1 = require("../../../shared/domain/result");
const prisma_service_1 = require("../../../shared/infra/prisma.service");
let PayrollUseCase = class PayrollUseCase {
    static { PayrollUseCase_1 = this; }
    prisma;
    uow;
    auditLogger;
    static DEFAULT_LEGAL_DEDUCTION_PCT = new decimal_1.Decimal(8);
    static MAX_DEDUCTION_RATIO_PCT = new decimal_1.Decimal(50);
    static OVERTIME_SURCHARGE_MULTIPLIER = new decimal_1.Decimal('1.25');
    constructor(prisma, uow, auditLogger) {
        this.prisma = prisma;
        this.uow = uow;
        this.auditLogger = auditLogger;
    }
    async createEmployee(actor, input, ipAddress) {
        const doc = input.documentNumber.trim().toUpperCase();
        const existing = await this.prisma.employee.findUnique({
            where: { documentNumber: doc },
        });
        if (existing) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', `Ya existe un empleado con documento ${doc}.`, 409));
        }
        if (input.userId) {
            const linked = await this.prisma.employee.findUnique({
                where: { userId: input.userId },
            });
            if (linked) {
                return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', 'El usuario indicado ya está vinculado a otra ficha de empleado.', 409));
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
                baseSalary: new decimal_1.Decimal(input.baseSalary).toFixed(4),
                commissionBasis: input.commissionBasis ?? client_1.CommissionBasis.VENTA_RECAUDADA,
                commissionRate: new decimal_1.Decimal(input.commissionRate ?? 0).toFixed(2),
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
        return (0, result_1.ok)(employee);
    }
    async listEmployees(actor, branchId) {
        const isRestrictedOwnOnly = actor.permissions.some((p) => p.resource === 'payroll.management' && p.action === 'L' && p.ownRecordsOnly);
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
    async recordAttendance(actor, input, ipAddress) {
        const employee = await this.prisma.employee.findUnique({
            where: { id: input.employeeId },
        });
        if (!employee || !employee.isActive) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Empleado no encontrado o inactivo.', 404));
        }
        const clockInDate = new Date(input.clockIn);
        const clockOutDate = input.clockOut ? new Date(input.clockOut) : null;
        if (clockOutDate && clockOutDate <= clockInDate) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'La hora de salida debe ser posterior a la hora de entrada.', 400));
        }
        let overtime = new decimal_1.Decimal(input.overtimeHours ?? 0);
        if (input.overtimeHours === undefined && clockOutDate) {
            const workedHours = new decimal_1.Decimal((clockOutDate.getTime() - clockInDate.getTime()) / (1000 * 60 * 60));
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
        return (0, result_1.ok)(record);
    }
    async createEmployeeLoan(actor, input, ipAddress) {
        const employee = await this.prisma.employee.findUnique({
            where: { id: input.employeeId },
        });
        if (!employee || !employee.isActive) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Empleado no encontrado o inactivo.', 404));
        }
        const total = new decimal_1.Decimal(input.totalAmount);
        const installment = new decimal_1.Decimal(input.installmentValue);
        if (total.lte(0) || installment.lte(0) || installment.gt(total)) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'El valor de la cuota debe ser positivo y no superar el monto total del préstamo.', 400));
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
        return (0, result_1.ok)(loan);
    }
    async calculateEmployeeCommissions(employeeId, startDate, endDate) {
        const employee = await this.prisma.employee.findUnique({
            where: { id: employeeId },
        });
        if (!employee) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Empleado no encontrado.', 404));
        }
        const ratePct = new decimal_1.Decimal(employee.commissionRate.toString());
        if (!employee.userId || ratePct.lte(0)) {
            return (0, result_1.ok)({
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
        const invoices = await this.prisma.invoice.findMany({
            where: {
                sellerId: employee.userId,
                status: { not: client_1.InvoiceStatus.ANULADA_PRE_TRANSMISION },
                issuedAt: { gte: startDate, lte: endDate },
            },
            include: {
                payments: true,
                receivable: true,
                creditNotes: true,
            },
            orderBy: { issuedAt: 'asc' },
        });
        let grossBase = new decimal_1.Decimal(0);
        let totalCreditNotes = new decimal_1.Decimal(0);
        let netCommissionTotal = new decimal_1.Decimal(0);
        const details = [];
        for (const inv of invoices) {
            const invSubtotal = new decimal_1.Decimal(inv.subtotal.toString());
            const invGrand = new decimal_1.Decimal(inv.grandTotal.toString());
            let commissionableBase = invSubtotal;
            if (employee.commissionBasis === client_1.CommissionBasis.VENTA_RECAUDADA) {
                const nonCreditPaid = inv.payments
                    .filter((p) => p.method !== client_1.PaymentMethod.CREDITO_INTERNO)
                    .reduce((acc, p) => acc.plus(new decimal_1.Decimal(p.amount.toString())), new decimal_1.Decimal(0));
                const arCollected = inv.receivable
                    ? new decimal_1.Decimal(inv.receivable.originalAmount.toString()).minus(new decimal_1.Decimal(inv.receivable.balanceAmount.toString()))
                    : new decimal_1.Decimal(0);
                const totalCollected = nonCreditPaid.plus(arCollected);
                const collectedRatio = invGrand.gt(0)
                    ? decimal_1.Decimal.min(1, totalCollected.dividedBy(invGrand))
                    : new decimal_1.Decimal(0);
                commissionableBase = invSubtotal.times(collectedRatio);
            }
            const cnDeducted = inv.creditNotes.reduce((acc, cn) => acc.plus(new decimal_1.Decimal(cn.totalAmount.toString())), new decimal_1.Decimal(0));
            const netBase = decimal_1.Decimal.max(0, commissionableBase.minus(cnDeducted));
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
        return (0, result_1.ok)({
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
    async generatePrePayroll(actor, input, ipAddress) {
        const code = input.code.trim().toUpperCase();
        const start = new Date(input.startDate);
        const end = new Date(input.endDate);
        if (end <= start) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'La fecha fin del periodo de nómina debe ser posterior a la fecha inicio.', 400));
        }
        const exists = await this.prisma.payrollPeriod.findUnique({ where: { code } });
        if (exists) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', `El periodo de nómina ${code} ya existe.`, 409));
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
        const proration = new decimal_1.Decimal(input.prorationFactor ?? 1);
        const preparedSlips = [];
        for (const emp of employees) {
            const monthlySalary = new decimal_1.Decimal(emp.baseSalary.toString());
            const baseEarned = monthlySalary.times(proration);
            const hourlyRate = monthlySalary.dividedBy(240);
            const totalOvertimeHours = emp.attendance.reduce((acc, a) => acc.plus(new decimal_1.Decimal(a.overtimeHours.toString())), new decimal_1.Decimal(0));
            const overtimeEarned = totalOvertimeHours
                .times(hourlyRate)
                .times(PayrollUseCase_1.OVERTIME_SURCHARGE_MULTIPLIER);
            const commRes = await this.calculateEmployeeCommissions(emp.id, start, end);
            const commissionsNet = commRes.isOk
                ? new decimal_1.Decimal(commRes.value.netCommissionAmount)
                : new decimal_1.Decimal(0);
            const totalEarned = baseEarned.plus(overtimeEarned).plus(commissionsNet);
            const legalDeductions = totalEarned
                .times(PayrollUseCase_1.DEFAULT_LEGAL_DEDUCTION_PCT)
                .dividedBy(100);
            const plannedLoanDeduction = emp.loans.reduce((acc, loan) => acc.plus(decimal_1.Decimal.min(new decimal_1.Decimal(loan.installmentValue.toString()), new decimal_1.Decimal(loan.remainingAmount.toString()))), new decimal_1.Decimal(0));
            const maxTotalDeductions = totalEarned
                .times(PayrollUseCase_1.MAX_DEDUCTION_RATIO_PCT)
                .dividedBy(100);
            const availableForLoans = decimal_1.Decimal.max(0, maxTotalDeductions.minus(legalDeductions));
            const loanDeductions = decimal_1.Decimal.min(plannedLoanDeduction, availableForLoans);
            const netPay = totalEarned.minus(legalDeductions).minus(loanDeductions);
            preparedSlips.push({
                employeeId: emp.id,
                baseEarned,
                overtimeEarned,
                commissionsNet,
                legalDeductions,
                loanDeductions,
                otherDeductions: new decimal_1.Decimal(0),
                netPay,
            });
        }
        const period = await this.uow.runInTransaction(async (tx) => {
            const p = await tx.payrollPeriod.create({
                data: {
                    code,
                    startDate: start,
                    endDate: end,
                    status: client_1.PayrollStatus.PRE_NOMINA,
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
            await this.auditLogger.log({
                userId: actor.userId,
                branchId: actor.branchId,
                ipAddress,
                module: 'PAYROLL',
                action: 'PRE_PAYROLL_GENERATED',
                entityName: 'PayrollPeriod',
                entityId: p.id,
                afterData: { code: p.code, employeesCount: p.slips.length },
            }, tx);
            return p;
        });
        return (0, result_1.ok)(period);
    }
    async updatePrePayrollSlip(actor, slipId, input, ipAddress) {
        const slip = await this.prisma.payrollSlip.findUnique({
            where: { id: slipId },
            include: { period: true },
        });
        if (!slip) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Desprendible de nómina no encontrado.', 404));
        }
        if (slip.period.status !== client_1.PayrollStatus.PRE_NOMINA) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', 'No se puede modificar un desprendible de un periodo de nómina ya cerrado.', 409));
        }
        const base = new decimal_1.Decimal(slip.baseEarned.toString());
        const overtime = input.overtimeEarned !== undefined
            ? new decimal_1.Decimal(input.overtimeEarned)
            : new decimal_1.Decimal(slip.overtimeEarned.toString());
        const comm = new decimal_1.Decimal(slip.commissionsNet.toString());
        const legal = new decimal_1.Decimal(slip.legalDeductions.toString());
        const loans = new decimal_1.Decimal(slip.loanDeductions.toString());
        const other = new decimal_1.Decimal(input.otherDeductions);
        const totalEarned = base.plus(overtime).plus(comm);
        const totalDeductions = legal.plus(loans).plus(other);
        const maxLegalCap = totalEarned
            .times(PayrollUseCase_1.MAX_DEDUCTION_RATIO_PCT)
            .dividedBy(100);
        if (totalDeductions.gt(maxLegalCap)) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `Las deducciones totales (${totalDeductions.toFixed(2)}) superan el tope legal máximo del 50% del devengado (${maxLegalCap.toFixed(2)}).`, 422));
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
        return (0, result_1.ok)(updated);
    }
    async closePayrollPeriod(actor, payrollPeriodId, ipAddress) {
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
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Periodo de nómina no encontrado.', 404));
        }
        if (period.status === client_1.PayrollStatus.CERRADA) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', `El periodo ${period.code} ya se encuentra cerrado.`, 409));
        }
        return this.uow.runInTransaction(async (tx) => {
            const totalsByBranch = new Map();
            const bankCsvLines = [
                'DOCUMENTO,NOMBRE_COMPLETO,PERIODO,NETO_A_PAGAR',
            ];
            for (const slip of period.slips) {
                let remainingLoanPayment = new decimal_1.Decimal(slip.loanDeductions.toString());
                for (const loan of slip.employee.loans) {
                    if (remainingLoanPayment.lte(0))
                        break;
                    const loanBal = new decimal_1.Decimal(loan.remainingAmount.toString());
                    const applied = decimal_1.Decimal.min(loanBal, remainingLoanPayment);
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
                const grossCost = new decimal_1.Decimal(slip.baseEarned.toString())
                    .plus(new decimal_1.Decimal(slip.overtimeEarned.toString()))
                    .plus(new decimal_1.Decimal(slip.commissionsNet.toString()));
                const branchPrev = totalsByBranch.get(slip.employee.branchId) ?? new decimal_1.Decimal(0);
                totalsByBranch.set(slip.employee.branchId, branchPrev.plus(grossCost));
                bankCsvLines.push(`${slip.employee.documentNumber},"${slip.employee.fullName}",${period.code},${new decimal_1.Decimal(slip.netPay.toString()).toFixed(2)}`);
            }
            const closedAt = new Date();
            const createdExpenseIds = [];
            for (const [branchId, totalCost] of totalsByBranch.entries()) {
                if (totalCost.lte(0))
                    continue;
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
                data: { status: client_1.PayrollStatus.CERRADA, closedAt },
            });
            await this.auditLogger.log({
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
            }, tx);
            return (0, result_1.ok)({
                payrollPeriodId: period.id,
                code: period.code,
                status: client_1.PayrollStatus.CERRADA,
                closedAt: closedAt.toISOString(),
                employeesPaid: period.slips.length,
                postedExpenseIds: createdExpenseIds,
                bankDispersionFlatFileCsv: bankCsvLines.join('\n'),
            });
        });
    }
};
exports.PayrollUseCase = PayrollUseCase;
exports.PayrollUseCase = PayrollUseCase = PayrollUseCase_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(1, (0, common_1.Inject)(ports_1.UNIT_OF_WORK_PORT)),
    __param(2, (0, common_1.Inject)(ports_1.AUDIT_LOGGER_PORT)),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService, Object, Object])
], PayrollUseCase);
//# sourceMappingURL=payroll.use-case.js.map