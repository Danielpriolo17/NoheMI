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
Object.defineProperty(exports, "__esModule", { value: true });
exports.AccountingArApUseCase = void 0;
const common_1 = require("@nestjs/common");
const ports_1 = require("../../../shared/application/ports");
const decimal_1 = require("../../../shared/domain/decimal");
const domain_error_1 = require("../../../shared/domain/domain-error");
const result_1 = require("../../../shared/domain/result");
const prisma_service_1 = require("../../../shared/infra/prisma.service");
let AccountingArApUseCase = class AccountingArApUseCase {
    prisma;
    uow;
    auditLogger;
    constructor(prisma, uow, auditLogger) {
        this.prisma = prisma;
        this.uow = uow;
        this.auditLogger = auditLogger;
    }
    async registerExpense(actor, input, ipAddress) {
        const expDate = new Date(input.expenseDate);
        const period = await this.prisma.accountingPeriod.findUnique({
            where: {
                year_month: {
                    year: expDate.getFullYear(),
                    month: expDate.getMonth() + 1,
                },
            },
        });
        if (period?.isClosed) {
            return (0, result_1.err)((0, domain_error_1.domainError)('PERIOD_CLOSED', `No se pueden registrar gastos en el periodo cerrado ${period.year}-${period.month}.`, 409));
        }
        const taxId = input.thirdPartyTaxId.trim().toUpperCase();
        const invNum = input.supplierInvoiceNum.trim().toUpperCase();
        const duplicate = await this.prisma.expense.findUnique({
            where: {
                thirdPartyTaxId_supplierInvoiceNum: {
                    thirdPartyTaxId: taxId,
                    supplierInvoiceNum: invNum,
                },
            },
        });
        if (duplicate) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', `La factura '${invNum}' del tercero ${taxId} ya fue registrada en Gastos (RF-22).`, 409));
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
                amount: new decimal_1.Decimal(input.amount).toFixed(4),
                taxAmount: new decimal_1.Decimal(input.taxAmount ?? 0).toFixed(4),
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
        return (0, result_1.ok)(expense);
    }
    async listExpenses(params) {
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
    async getAccountsReceivableAging(customerId) {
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
        let corriente = new decimal_1.Decimal(0);
        let d1To30 = new decimal_1.Decimal(0);
        let d31To60 = new decimal_1.Decimal(0);
        let d61To90 = new decimal_1.Decimal(0);
        let over90 = new decimal_1.Decimal(0);
        const items = receivables.map((ar) => {
            const daysOverdue = Math.floor((nowMs - ar.dueDate.getTime()) / msPerDay);
            const bal = new decimal_1.Decimal(ar.balanceAmount.toString());
            let bucket = 'CORRIENTE';
            if (daysOverdue <= 0) {
                corriente = corriente.plus(bal);
            }
            else if (daysOverdue <= 30) {
                bucket = '1-30';
                d1To30 = d1To30.plus(bal);
            }
            else if (daysOverdue <= 60) {
                bucket = '31-60';
                d31To60 = d31To60.plus(bal);
            }
            else if (daysOverdue <= 90) {
                bucket = '61-90';
                d61To90 = d61To90.plus(bal);
            }
            else {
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
    async syncOverdueCustomerBlocks(actor, ipAddress) {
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
        const blockedIds = [];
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
    async listAccountsPayable(supplierId) {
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
            const earlyDiscountAvailable = ap.earlyPayDeadline !== null &&
                ap.earlyPayDeadline >= now &&
                new decimal_1.Decimal(ap.supplier.earlyPayDiscount.toString()).gt(0);
            const potentialDiscount = earlyDiscountAvailable
                ? new decimal_1.Decimal(ap.balanceAmount.toString())
                    .times(new decimal_1.Decimal(ap.supplier.earlyPayDiscount.toString()))
                    .dividedBy(100)
                : new decimal_1.Decimal(0);
            return {
                ...ap,
                originalAmount: ap.originalAmount.toString(),
                balanceAmount: ap.balanceAmount.toString(),
                earlyDiscountAvailable,
                potentialEarlyPaySavings: potentialDiscount.toFixed(4),
            };
        });
    }
    async payAccountPayable(actor, accountPayableId, input, ipAddress) {
        const ap = await this.prisma.accountPayable.findUnique({
            where: { id: accountPayableId },
            include: { supplier: true },
        });
        if (!ap) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Cuenta por pagar no encontrada.', 404));
        }
        if (ap.status === 'PAGADA') {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', 'Esta cuenta por pagar ya fue cancelada.', 409));
        }
        const currentBal = new decimal_1.Decimal(ap.balanceAmount.toString());
        const payAmt = new decimal_1.Decimal(input.paymentAmount);
        if (payAmt.lte(0) || payAmt.gt(currentBal)) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `El monto a pagar (${payAmt.toFixed(2)}) debe estar entre 0 y el saldo actual (${currentBal.toFixed(2)}).`, 400));
        }
        let discountTaken = new decimal_1.Decimal(0);
        if (input.applyEarlyPayDiscount &&
            new decimal_1.Decimal(ap.supplier.earlyPayDiscount.toString()).gt(0)) {
            discountTaken = payAmt
                .times(new decimal_1.Decimal(ap.supplier.earlyPayDiscount.toString()))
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
            await this.auditLogger.log({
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
            }, tx);
            return u;
        });
        return (0, result_1.ok)({
            accountPayableId: updated.id,
            supplierInvoiceNum: updated.supplierInvoiceNum,
            paidAmount: payAmt.toFixed(4),
            earlyPayDiscountSaved: discountTaken.toFixed(4),
            netBankDisbursed: payAmt.minus(discountTaken).toFixed(4),
            remainingBalance: updated.balanceAmount.toString(),
            status: updated.status,
        });
    }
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
        const buckets = new Map();
        const getWeekKey = (d) => {
            const ref = d < now ? now : d;
            const diffDays = Math.floor((ref.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
            const weekIndex = Math.floor(diffDays / 7);
            const start = new Date(now.getTime() + weekIndex * 7 * 24 * 60 * 60 * 1000);
            return start.toISOString().slice(0, 10);
        };
        const ensureBucket = (key) => {
            if (!buckets.has(key)) {
                buckets.set(key, {
                    weekStart: key,
                    expectedInflows: new decimal_1.Decimal(0),
                    scheduledOutflows: new decimal_1.Decimal(0),
                });
            }
            return buckets.get(key);
        };
        let totalInflows = new decimal_1.Decimal(0);
        let totalOutflows = new decimal_1.Decimal(0);
        for (const ar of receivables) {
            const val = new decimal_1.Decimal(ar.balanceAmount.toString());
            totalInflows = totalInflows.plus(val);
            ensureBucket(getWeekKey(ar.dueDate)).expectedInflows = ensureBucket(getWeekKey(ar.dueDate)).expectedInflows.plus(val);
        }
        for (const ap of payables) {
            const val = new decimal_1.Decimal(ap.balanceAmount.toString());
            totalOutflows = totalOutflows.plus(val);
            ensureBucket(getWeekKey(ap.dueDate)).scheduledOutflows = ensureBucket(getWeekKey(ap.dueDate)).scheduledOutflows.plus(val);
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
};
exports.AccountingArApUseCase = AccountingArApUseCase;
exports.AccountingArApUseCase = AccountingArApUseCase = __decorate([
    (0, common_1.Injectable)(),
    __param(1, (0, common_1.Inject)(ports_1.UNIT_OF_WORK_PORT)),
    __param(2, (0, common_1.Inject)(ports_1.AUDIT_LOGGER_PORT)),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService, Object, Object])
], AccountingArApUseCase);
//# sourceMappingURL=accounting-ar-ap.use-case.js.map