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
exports.BiAnalyticsUseCase = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const ports_1 = require("../../../shared/application/ports");
const decimal_1 = require("../../../shared/domain/decimal");
const domain_error_1 = require("../../../shared/domain/domain-error");
const result_1 = require("../../../shared/domain/result");
const prisma_service_1 = require("../../../shared/infra/prisma.service");
let BiAnalyticsUseCase = class BiAnalyticsUseCase {
    prisma;
    auditLogger;
    constructor(prisma, auditLogger) {
        this.prisma = prisma;
        this.auditLogger = auditLogger;
    }
    async getExecutiveDashboard(params) {
        const end = params.to ? new Date(params.to) : new Date();
        const start = params.from
            ? new Date(params.from)
            : new Date(end.getFullYear(), end.getMonth(), 1);
        const invoiceWhere = {
            status: { not: client_1.InvoiceStatus.ANULADA_PRE_TRANSMISION },
            issuedAt: { gte: start, lte: end },
            ...(params.branchId ? { branchId: params.branchId } : {}),
        };
        const [invoices, creditNotesAgg, paymentsByMethod, openShiftsCount, pendingDispatchesCount, overdueArAgg, lowStockCount, unresolvedAlertsCount, expensesAgg,] = await Promise.all([
            this.prisma.invoice.findMany({
                where: invoiceWhere,
                select: { id: true, grandTotal: true, subtotal: true, taxTotal: true },
            }),
            this.prisma.creditNote.aggregate({
                where: {
                    createdAt: { gte: start, lte: end },
                    ...(params.branchId ? { invoice: { branchId: params.branchId } } : {}),
                },
                _sum: { totalAmount: true },
            }),
            this.prisma.invoicePayment.groupBy({
                by: ['method'],
                where: { invoice: invoiceWhere },
                _sum: { amount: true },
                _count: { id: true },
            }),
            this.prisma.cashShift.count({
                where: {
                    status: client_1.CashShiftStatus.ABIERTO,
                    ...(params.branchId ? { branchId: params.branchId } : {}),
                },
            }),
            this.prisma.dispatchOrder.count({
                where: {
                    status: {
                        in: [
                            client_1.DispatchStatus.PENDIENTE_ALISTAMIENTO,
                            client_1.DispatchStatus.EN_ALISTAMIENTO,
                            client_1.DispatchStatus.CARGADO,
                            client_1.DispatchStatus.EN_RUTA,
                        ],
                    },
                    ...(params.branchId ? { invoice: { branchId: params.branchId } } : {}),
                },
            }),
            this.prisma.accountReceivable.aggregate({
                where: {
                    status: { in: ['PENDIENTE', 'PARCIAL', 'VENCIDA'] },
                    balanceAmount: { gt: 0 },
                    dueDate: { lt: new Date() },
                },
                _sum: { balanceAmount: true },
                _count: { id: true },
            }),
            this.prisma.$queryRaw `
        SELECT COUNT(*)::bigint AS count
        FROM "inventory_balances" ib
        INNER JOIN "warehouses" w ON w."id" = ib."warehouseId"
        WHERE ib."minStock" > 0
          AND ib."availableQty" <= ib."minStock"
          AND (${params.branchId ?? null}::uuid IS NULL OR w."branchId" = ${params.branchId ?? null}::uuid)
      `,
            this.prisma.fraudAlert.count({
                where: {
                    isResolved: false,
                    ...(params.branchId ? { branchId: params.branchId } : {}),
                },
            }),
            this.prisma.expense.aggregate({
                where: {
                    expenseDate: { gte: start, lte: end },
                    ...(params.branchId ? { branchId: params.branchId } : {}),
                },
                _sum: { amount: true },
            }),
        ]);
        const grossSales = invoices.reduce((acc, i) => acc.plus(new decimal_1.Decimal(i.grandTotal.toString())), new decimal_1.Decimal(0));
        const totalCn = new decimal_1.Decimal(creditNotesAgg._sum.totalAmount?.toString() ?? '0');
        const netSales = decimal_1.Decimal.max(0, grossSales.minus(totalCn));
        const avgTicket = invoices.length > 0
            ? grossSales.dividedBy(invoices.length)
            : new decimal_1.Decimal(0);
        return {
            period: { from: start.toISOString(), to: end.toISOString() },
            branchId: params.branchId ?? 'ALL',
            kpis: {
                invoiceCount: invoices.length,
                grossSales: grossSales.toFixed(4),
                creditNotesTotal: totalCn.toFixed(4),
                netSales: netSales.toFixed(4),
                averageTicket: avgTicket.toFixed(4),
                operatingExpenses: new decimal_1.Decimal(expensesAgg._sum.amount?.toString() ?? '0').toFixed(4),
                openCashShifts: openShiftsCount,
                pendingDispatches: pendingDispatchesCount,
                overdueReceivablesCount: overdueArAgg._count.id,
                overdueReceivablesAmount: new decimal_1.Decimal(overdueArAgg._sum.balanceAmount?.toString() ?? '0').toFixed(4),
                lowStockAlertsCount: Number(lowStockCount[0]?.count ?? 0n),
                unresolvedFraudAlerts: unresolvedAlertsCount,
            },
            paymentMethodBreakdown: paymentsByMethod.map((pm) => ({
                method: pm.method,
                transactions: pm._count.id,
                amount: new decimal_1.Decimal(pm._sum.amount?.toString() ?? '0').toFixed(4),
            })),
        };
    }
    async getProfitabilityAndAbcReport(params) {
        const end = params.to ? new Date(params.to) : new Date();
        const start = params.from
            ? new Date(params.from)
            : new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
        const periodDays = Math.max(1, Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)));
        const soldItems = await this.prisma.invoiceItem.findMany({
            where: {
                invoice: {
                    status: { not: client_1.InvoiceStatus.ANULADA_PRE_TRANSMISION },
                    issuedAt: { gte: start, lte: end },
                    ...(params.branchId ? { branchId: params.branchId } : {}),
                },
            },
            include: {
                product: {
                    select: {
                        id: true,
                        sku: true,
                        name: true,
                        category: { select: { name: true } },
                    },
                },
            },
        });
        const balances = await this.prisma.inventoryBalance.findMany({
            where: params.branchId ? { warehouse: { branchId: params.branchId } } : undefined,
            include: {
                product: {
                    select: {
                        id: true,
                        sku: true,
                        name: true,
                        category: { select: { name: true } },
                    },
                },
            },
        });
        const stockByProduct = new Map();
        for (const b of balances) {
            const qty = new decimal_1.Decimal(b.physicalQty.toString());
            const val = qty.times(new decimal_1.Decimal(b.averageCost.toString()));
            const prev = stockByProduct.get(b.productId);
            if (prev) {
                prev.qty = prev.qty.plus(qty);
                prev.valuation = prev.valuation.plus(val);
            }
            else {
                stockByProduct.set(b.productId, {
                    qty,
                    valuation: val,
                    sku: b.product.sku,
                    name: b.product.name,
                    categoryName: b.product.category.name,
                });
            }
        }
        const aggMap = new Map();
        for (const item of soldItems) {
            const qty = new decimal_1.Decimal(item.soldQtyInBase.toString());
            const netRev = new decimal_1.Decimal(item.lineTotal.toString()).minus(new decimal_1.Decimal(item.taxAmount.toString()));
            const cogs = qty.times(new decimal_1.Decimal(item.unitCostSnapshot.toString()));
            const curr = aggMap.get(item.productId);
            if (curr) {
                curr.unitsSold = curr.unitsSold.plus(qty);
                curr.netRevenue = curr.netRevenue.plus(netRev);
                curr.cogs = curr.cogs.plus(cogs);
            }
            else {
                aggMap.set(item.productId, {
                    productId: item.productId,
                    sku: item.product.sku,
                    name: item.product.name,
                    categoryName: item.product.category.name,
                    unitsSold: qty,
                    netRevenue: netRev,
                    cogs,
                });
            }
        }
        const entries = Array.from(aggMap.values()).map((e) => ({
            ...e,
            grossProfit: e.netRevenue.minus(e.cogs),
        }));
        const totalRevenue = entries.reduce((acc, e) => acc.plus(e.netRevenue), new decimal_1.Decimal(0));
        const totalCogs = entries.reduce((acc, e) => acc.plus(e.cogs), new decimal_1.Decimal(0));
        const totalProfit = totalRevenue.minus(totalCogs);
        const profitClassMap = new Map();
        const sortedByProfit = [...entries].sort((a, b) => b.grossProfit.minus(a.grossProfit).toNumber());
        let cumProfit = new decimal_1.Decimal(0);
        for (const e of sortedByProfit) {
            cumProfit = cumProfit.plus(decimal_1.Decimal.max(0, e.grossProfit));
            const pct = totalProfit.gt(0)
                ? cumProfit.dividedBy(totalProfit).times(100)
                : new decimal_1.Decimal(100);
            profitClassMap.set(e.productId, pct.lte(80) ? 'A' : pct.lte(95) ? 'B' : 'C');
        }
        const sortedByRevenue = [...entries].sort((a, b) => b.netRevenue.minus(a.netRevenue).toNumber());
        let cumRev = new decimal_1.Decimal(0);
        const paretoAbc = sortedByRevenue.map((e) => {
            cumRev = cumRev.plus(e.netRevenue);
            const cumRevPct = totalRevenue.gt(0)
                ? cumRev.dividedBy(totalRevenue).times(100)
                : new decimal_1.Decimal(100);
            const revClass = cumRevPct.lte(80)
                ? 'A'
                : cumRevPct.lte(95)
                    ? 'B'
                    : 'C';
            const stockInfo = stockByProduct.get(e.productId);
            const dailyVelocity = e.unitsSold.dividedBy(periodDays);
            const daysRemaining = stockInfo && dailyVelocity.gt(0)
                ? Math.round(stockInfo.qty.dividedBy(dailyVelocity).toNumber())
                : null;
            const marginPct = e.netRevenue.gt(0)
                ? e.grossProfit.dividedBy(e.netRevenue).times(100)
                : new decimal_1.Decimal(0);
            return {
                productId: e.productId,
                sku: e.sku,
                name: e.name,
                categoryName: e.categoryName,
                unitsSold: e.unitsSold.toFixed(4),
                netRevenue: e.netRevenue.toFixed(4),
                cogs: e.cogs.toFixed(4),
                grossProfit: e.grossProfit.toFixed(4),
                grossMarginPct: marginPct.toFixed(2),
                cumulativeRevenuePct: cumRevPct.toFixed(2),
                abcClassByRevenue: revClass,
                abcClassByProfit: profitClassMap.get(e.productId) ?? 'C',
                daysOfInventoryRemaining: daysRemaining,
            };
        });
        let deadStockValuation = new decimal_1.Decimal(0);
        const deadStockBoneInventory = [];
        for (const [productId, st] of stockByProduct.entries()) {
            if (st.qty.gt(0) && !aggMap.has(productId)) {
                deadStockValuation = deadStockValuation.plus(st.valuation);
                deadStockBoneInventory.push({
                    productId,
                    sku: st.sku,
                    name: st.name,
                    categoryName: st.categoryName,
                    physicalQty: st.qty.toFixed(4),
                    immobilizedCapital: st.valuation.toFixed(4),
                });
            }
        }
        deadStockBoneInventory.sort((a, b) => Number(b.immobilizedCapital) - Number(a.immobilizedCapital));
        const overallMargin = totalRevenue.gt(0)
            ? totalProfit.dividedBy(totalRevenue).times(100)
            : new decimal_1.Decimal(0);
        return {
            periodDays,
            summary: {
                totalNetRevenue: totalRevenue.toFixed(4),
                totalCogs: totalCogs.toFixed(4),
                totalGrossProfit: totalProfit.toFixed(4),
                overallGrossMarginPct: overallMargin.toFixed(2),
                deadStockValuation: deadStockValuation.toFixed(4),
            },
            paretoAbc,
            deadStockBoneInventory,
        };
    }
    async getFraudRedFlagsReport(onlyUnresolved = true) {
        const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
        const [alerts, cartRemovalsByUser, negativeAdjustmentsByUser, voidedByUser] = await Promise.all([
            this.prisma.fraudAlert.findMany({
                where: onlyUnresolved ? { isResolved: false } : undefined,
                orderBy: [{ severity: 'desc' }, { createdAt: 'desc' }],
                take: 100,
            }),
            this.prisma.auditLog.groupBy({
                by: ['userId'],
                where: {
                    action: 'POS_CART_ITEM_REMOVED',
                    createdAt: { gte: thirtyDaysAgo },
                    userId: { not: null },
                },
                _count: { id: true },
            }),
            this.prisma.kardexMovement.groupBy({
                by: ['userId'],
                where: {
                    movementType: {
                        in: [client_1.KardexMovementType.AJUSTE_NEGATIVO, client_1.KardexMovementType.MERMA_CORTE],
                    },
                    createdAt: { gte: thirtyDaysAgo },
                },
                _count: { id: true },
                _sum: { totalCost: true },
            }),
            this.prisma.invoice.groupBy({
                by: ['cashierId'],
                where: {
                    status: client_1.InvoiceStatus.ANULADA_PRE_TRANSMISION,
                    issuedAt: { gte: thirtyDaysAgo },
                },
                _count: { id: true },
            }),
        ]);
        return {
            activeAlertsCount: alerts.filter((a) => !a.isResolved).length,
            alerts,
            behavioralRedFlagsLast30Days: {
                cartItemRemovalsByCashier: cartRemovalsByUser.map((r) => ({
                    userId: r.userId,
                    removalsCount: r._count.id,
                })),
                negativeAdjustmentsByUser: negativeAdjustmentsByUser.map((r) => ({
                    userId: r.userId,
                    adjustmentsCount: r._count.id,
                    totalCostImpact: new decimal_1.Decimal(r._sum.totalCost?.toString() ?? '0').toFixed(4),
                })),
                voidedInvoicesByCashier: voidedByUser.map((r) => ({
                    cashierId: r.cashierId,
                    voidedCount: r._count.id,
                })),
            },
        };
    }
    async resolveFraudAlert(actor, alertId, resolutionNotes, ipAddress) {
        const alert = await this.prisma.fraudAlert.findUnique({
            where: { id: alertId },
        });
        if (!alert) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Alerta antifraude no encontrada.', 404));
        }
        const updated = await this.prisma.fraudAlert.update({
            where: { id: alert.id },
            data: {
                isResolved: true,
                resolvedBy: actor.userId,
            },
        });
        await this.auditLogger.log({
            userId: actor.userId,
            branchId: actor.branchId,
            ipAddress,
            module: 'BI_AUDIT',
            action: 'FRAUD_ALERT_RESOLVED',
            entityName: 'FraudAlert',
            entityId: alert.id,
            afterData: { isResolved: true, resolutionNotes },
        });
        return (0, result_1.ok)(updated);
    }
};
exports.BiAnalyticsUseCase = BiAnalyticsUseCase;
exports.BiAnalyticsUseCase = BiAnalyticsUseCase = __decorate([
    (0, common_1.Injectable)(),
    __param(1, (0, common_1.Inject)(ports_1.AUDIT_LOGGER_PORT)),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService, Object])
], BiAnalyticsUseCase);
//# sourceMappingURL=bi-analytics.use-case.js.map