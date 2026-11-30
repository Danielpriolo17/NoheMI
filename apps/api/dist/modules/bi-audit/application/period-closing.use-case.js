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
exports.PeriodClosingUseCase = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const ports_1 = require("../../../shared/application/ports");
const decimal_1 = require("../../../shared/domain/decimal");
const domain_error_1 = require("../../../shared/domain/domain-error");
const result_1 = require("../../../shared/domain/result");
const prisma_service_1 = require("../../../shared/infra/prisma.service");
let PeriodClosingUseCase = class PeriodClosingUseCase {
    prisma;
    auditLogger;
    constructor(prisma, auditLogger) {
        this.prisma = prisma;
        this.auditLogger = auditLogger;
    }
    async closeAccountingPeriod(actor, input, ipAddress) {
        const periodStart = new Date(input.year, input.month - 1, 1, 0, 0, 0, 0);
        const periodEnd = new Date(input.year, input.month, 0, 23, 59, 59, 999);
        const existing = await this.prisma.accountingPeriod.findUnique({
            where: { year_month: { year: input.year, month: input.month } },
        });
        if (existing?.isClosed) {
            return (0, result_1.err)((0, domain_error_1.domainError)('PERIOD_CLOSED', `El periodo ${input.year}-${String(input.month).padStart(2, '0')} ya fue cerrado definitivamente.`, 409));
        }
        const [openShiftsCount, pendingDianCount, inTransitTransfersCount] = await Promise.all([
            this.prisma.cashShift.count({
                where: {
                    status: client_1.CashShiftStatus.ABIERTO,
                    openedAt: { gte: periodStart, lte: periodEnd },
                },
            }),
            this.prisma.invoice.count({
                where: {
                    status: {
                        in: [
                            client_1.InvoiceStatus.EMITIDA_LOCAL,
                            client_1.InvoiceStatus.CONTINGENCIA_PENDIENTE,
                        ],
                    },
                    issuedAt: { gte: periodStart, lte: periodEnd },
                },
            }),
            this.prisma.stockTransfer.count({
                where: {
                    status: client_1.TransferStatus.EN_TRANSITO,
                    dispatchedAt: { gte: periodStart, lte: periodEnd },
                },
            }),
        ]);
        const blockers = [];
        if (openShiftsCount > 0) {
            blockers.push(`Existen ${openShiftsCount} turno(s) de caja aún ABIERTOS en el periodo.`);
        }
        if (pendingDianCount > 0) {
            blockers.push(`Existen ${pendingDianCount} factura(s) pendientes de transmisión electrónica DIAN.`);
        }
        if (inTransitTransfersCount > 0) {
            blockers.push(`Existen ${inTransitTransfersCount} traslado(s) EN_TRANSITO sin conciliar.`);
        }
        if (blockers.length > 0) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', 'No se puede ejecutar el cierre de periodo hasta resolver las validaciones pendientes (RF-31).', 409, { blockers }));
        }
        const closedPeriod = await this.prisma.accountingPeriod.upsert({
            where: { year_month: { year: input.year, month: input.month } },
            update: {
                isClosed: true,
                closedBy: actor.userId,
                closedAt: new Date(),
            },
            create: {
                year: input.year,
                month: input.month,
                isClosed: true,
                closedBy: actor.userId,
                closedAt: new Date(),
            },
        });
        const auxiliaryBooks = await this.buildFiscalAuxiliaryPackage(input.year, input.month);
        await this.auditLogger.log({
            userId: actor.userId,
            branchId: actor.branchId,
            ipAddress,
            module: 'BI_CLOSING',
            action: 'ACCOUNTING_PERIOD_CLOSED',
            entityName: 'AccountingPeriod',
            entityId: closedPeriod.id,
            afterData: {
                year: input.year,
                month: input.month,
                summary: auxiliaryBooks.summary,
            },
        });
        return (0, result_1.ok)({
            periodId: closedPeriod.id,
            year: closedPeriod.year,
            month: closedPeriod.month,
            isClosed: closedPeriod.isClosed,
            closedAt: closedPeriod.closedAt?.toISOString(),
            fiscalPackage: auxiliaryBooks,
        });
    }
    async buildFiscalAuxiliaryPackage(year, month) {
        const start = new Date(year, month - 1, 1, 0, 0, 0, 0);
        const end = new Date(year, month, 0, 23, 59, 59, 999);
        const [invoices, creditNotes, receipts, expenses, balances] = await Promise.all([
            this.prisma.invoice.findMany({
                where: {
                    status: { not: client_1.InvoiceStatus.ANULADA_PRE_TRANSMISION },
                    issuedAt: { gte: start, lte: end },
                },
                include: {
                    customer: { select: { taxId: true, fullName: true } },
                },
                orderBy: { issuedAt: 'asc' },
            }),
            this.prisma.creditNote.findMany({
                where: { createdAt: { gte: start, lte: end } },
                include: { invoice: { select: { fullNumber: true } } },
            }),
            this.prisma.goodsReceipt.findMany({
                where: {
                    status: 'APROBADA',
                    createdAt: { gte: start, lte: end },
                },
                include: {
                    purchaseOrder: {
                        include: { supplier: { select: { taxId: true, businessName: true } } },
                    },
                    items: true,
                },
            }),
            this.prisma.expense.findMany({
                where: { expenseDate: { gte: start, lte: end } },
            }),
            this.prisma.inventoryBalance.findMany({
                where: { physicalQty: { gt: 0 } },
            }),
        ]);
        const salesSubtotal = invoices.reduce((acc, i) => acc.plus(new decimal_1.Decimal(i.subtotal.toString())), new decimal_1.Decimal(0));
        const salesVat = invoices.reduce((acc, i) => acc.plus(new decimal_1.Decimal(i.taxTotal.toString())), new decimal_1.Decimal(0));
        const salesRetentions = invoices.reduce((acc, i) => acc.plus(new decimal_1.Decimal(i.retentionTotal.toString())), new decimal_1.Decimal(0));
        const creditNotesTotal = creditNotes.reduce((acc, cn) => acc.plus(new decimal_1.Decimal(cn.totalAmount.toString())), new decimal_1.Decimal(0));
        const purchasesTotal = receipts.reduce((acc, r) => {
            const rSum = r.items.reduce((s, item) => s.plus(new decimal_1.Decimal(item.countedQtyInBase.toString()).times(new decimal_1.Decimal(item.landedUnitCost.toString()))), new decimal_1.Decimal(0));
            return acc.plus(rSum);
        }, new decimal_1.Decimal(0));
        const expensesTotal = expenses.reduce((acc, e) => acc.plus(new decimal_1.Decimal(e.amount.toString())), new decimal_1.Decimal(0));
        const inventoryValuation = balances.reduce((acc, b) => acc.plus(new decimal_1.Decimal(b.physicalQty.toString()).times(new decimal_1.Decimal(b.averageCost.toString()))), new decimal_1.Decimal(0));
        const csvRows = [
            'TIPO_DOC,NUMERO,FECHA,TERCERO_NIT,TERCERO_NOMBRE,SUBTOTAL,IVA,TOTAL,CUFE',
            ...invoices.map((i) => `FACTURA,${i.fullNumber},${i.issuedAt.toISOString().slice(0, 10)},${i.customer.taxId},"${i.customer.fullName}",${i.subtotal.toString()},${i.taxTotal.toString()},${i.grandTotal.toString()},${i.cufe ?? ''}`),
        ];
        return {
            period: `${year}-${String(month).padStart(2, '0')}`,
            summary: {
                invoicesCount: invoices.length,
                salesSubtotal: salesSubtotal.toFixed(4),
                salesVatGenerated: salesVat.toFixed(4),
                salesRetentions: salesRetentions.toFixed(4),
                creditNotesTotal: creditNotesTotal.toFixed(4),
                purchasesLandedTotal: purchasesTotal.toFixed(4),
                operatingExpensesTotal: expensesTotal.toFixed(4),
                closingInventoryValuation: inventoryValuation.toFixed(4),
            },
            salesAuxiliaryCsv: csvRows.join('\n'),
        };
    }
    async listPeriods() {
        return this.prisma.accountingPeriod.findMany({
            orderBy: [{ year: 'desc' }, { month: 'desc' }],
        });
    }
};
exports.PeriodClosingUseCase = PeriodClosingUseCase;
exports.PeriodClosingUseCase = PeriodClosingUseCase = __decorate([
    (0, common_1.Injectable)(),
    __param(1, (0, common_1.Inject)(ports_1.AUDIT_LOGGER_PORT)),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService, Object])
], PeriodClosingUseCase);
//# sourceMappingURL=period-closing.use-case.js.map