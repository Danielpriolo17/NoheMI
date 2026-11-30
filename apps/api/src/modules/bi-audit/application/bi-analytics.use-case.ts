import { Inject, Injectable } from '@nestjs/common';
import {
  CashShiftStatus,
  DispatchStatus,
  InvoiceStatus,
  KardexMovementType,
} from '@prisma/client';
import {
  AUDIT_LOGGER_PORT,
  AuditLoggerPort,
} from '../../../shared/application/ports';
import { Decimal } from '../../../shared/domain/decimal';
import { DomainError, domainError } from '../../../shared/domain/domain-error';
import { err, ok, Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { AuthenticatedUser } from '../../security/domain/auth.types';

export interface ParetoAbcItem {
  productId: string;
  sku: string;
  name: string;
  categoryName: string;
  unitsSold: string;
  netRevenue: string;
  cogs: string;
  grossProfit: string;
  grossMarginPct: string;
  cumulativeRevenuePct: string;
  abcClassByRevenue: 'A' | 'B' | 'C';
  abcClassByProfit: 'A' | 'B' | 'C';
  daysOfInventoryRemaining: number | null;
}

@Injectable()
export class BiAnalyticsUseCase {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(AUDIT_LOGGER_PORT)
    private readonly auditLogger: AuditLoggerPort,
  ) {}

  /**
   * RF-28: Dashboard Gerencial en Tiempo Real con indicadores clave.
   */
  async getExecutiveDashboard(params: {
    branchId?: string;
    from?: string;
    to?: string;
  }) {
    const end = params.to ? new Date(params.to) : new Date();
    const start = params.from
      ? new Date(params.from)
      : new Date(end.getFullYear(), end.getMonth(), 1);

    const invoiceWhere = {
      status: { not: InvoiceStatus.ANULADA_PRE_TRANSMISION },
      issuedAt: { gte: start, lte: end },
      ...(params.branchId ? { branchId: params.branchId } : {}),
    };

    const [
      invoices,
      creditNotesAgg,
      paymentsByMethod,
      openShiftsCount,
      pendingDispatchesCount,
      overdueArAgg,
      lowStockCount,
      unresolvedAlertsCount,
      expensesAgg,
    ] = await Promise.all([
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
          status: CashShiftStatus.ABIERTO,
          ...(params.branchId ? { branchId: params.branchId } : {}),
        },
      }),
      this.prisma.dispatchOrder.count({
        where: {
          status: {
            in: [
              DispatchStatus.PENDIENTE_ALISTAMIENTO,
              DispatchStatus.EN_ALISTAMIENTO,
              DispatchStatus.CARGADO,
              DispatchStatus.EN_RUTA,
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
      this.prisma.$queryRaw<Array<{ count: bigint }>>`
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

    const grossSales = invoices.reduce(
      (acc, i) => acc.plus(new Decimal(i.grandTotal.toString())),
      new Decimal(0),
    );
    const totalCn = new Decimal(
      creditNotesAgg._sum.totalAmount?.toString() ?? '0',
    );
    const netSales = Decimal.max(0, grossSales.minus(totalCn));
    const avgTicket =
      invoices.length > 0
        ? grossSales.dividedBy(invoices.length)
        : new Decimal(0);

    return {
      period: { from: start.toISOString(), to: end.toISOString() },
      branchId: params.branchId ?? 'ALL',
      kpis: {
        invoiceCount: invoices.length,
        grossSales: grossSales.toFixed(4),
        creditNotesTotal: totalCn.toFixed(4),
        netSales: netSales.toFixed(4),
        averageTicket: avgTicket.toFixed(4),
        operatingExpenses: new Decimal(
          expensesAgg._sum.amount?.toString() ?? '0',
        ).toFixed(4),
        openCashShifts: openShiftsCount,
        pendingDispatches: pendingDispatchesCount,
        overdueReceivablesCount: overdueArAgg._count.id,
        overdueReceivablesAmount: new Decimal(
          overdueArAgg._sum.balanceAmount?.toString() ?? '0',
        ).toFixed(4),
        lowStockAlertsCount: Number(lowStockCount[0]?.count ?? 0n),
        unresolvedFraudAlerts: unresolvedAlertsCount,
      },
      paymentMethodBreakdown: paymentsByMethod.map((pm) => ({
        method: pm.method,
        transactions: pm._count.id,
        amount: new Decimal(pm._sum.amount?.toString() ?? '0').toFixed(4),
      })),
    };
  }

  /**
   * RF-29: Rentabilidad Real, Clasificación Pareto ABC (ingresos y utilidad),
   * Rotación (días de inventario) e Inventario de Nula Rotación ("Inventario Hueso").
   */
  async getProfitabilityAndAbcReport(params: {
    branchId?: string;
    from?: string;
    to?: string;
    deadStockDays?: number;
  }): Promise<{
    periodDays: number;
    summary: {
      totalNetRevenue: string;
      totalCogs: string;
      totalGrossProfit: string;
      overallGrossMarginPct: string;
      deadStockValuation: string;
    };
    paretoAbc: ParetoAbcItem[];
    deadStockBoneInventory: Array<Record<string, unknown>>;
  }> {
    const end = params.to ? new Date(params.to) : new Date();
    const start = params.from
      ? new Date(params.from)
      : new Date(end.getTime() - 30 * 24 * 60 * 60 * 1000);
    const periodDays = Math.max(
      1,
      Math.ceil((end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)),
    );

    const soldItems = await this.prisma.invoiceItem.findMany({
      where: {
        invoice: {
          status: { not: InvoiceStatus.ANULADA_PRE_TRANSMISION },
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

    const stockByProduct = new Map<
      string,
      { qty: Decimal; valuation: Decimal; sku: string; name: string; categoryName: string }
    >();
    for (const b of balances) {
      const qty = new Decimal(b.physicalQty.toString());
      const val = qty.times(new Decimal(b.averageCost.toString()));
      const prev = stockByProduct.get(b.productId);
      if (prev) {
        prev.qty = prev.qty.plus(qty);
        prev.valuation = prev.valuation.plus(val);
      } else {
        stockByProduct.set(b.productId, {
          qty,
          valuation: val,
          sku: b.product.sku,
          name: b.product.name,
          categoryName: b.product.category.name,
        });
      }
    }

    const aggMap = new Map<
      string,
      {
        productId: string;
        sku: string;
        name: string;
        categoryName: string;
        unitsSold: Decimal;
        netRevenue: Decimal;
        cogs: Decimal;
      }
    >();

    for (const item of soldItems) {
      const qty = new Decimal(item.soldQtyInBase.toString());
      const netRev = new Decimal(item.lineTotal.toString()).minus(
        new Decimal(item.taxAmount.toString()),
      );
      const cogs = qty.times(new Decimal(item.unitCostSnapshot.toString()));

      const curr = aggMap.get(item.productId);
      if (curr) {
        curr.unitsSold = curr.unitsSold.plus(qty);
        curr.netRevenue = curr.netRevenue.plus(netRev);
        curr.cogs = curr.cogs.plus(cogs);
      } else {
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

    const totalRevenue = entries.reduce(
      (acc, e) => acc.plus(e.netRevenue),
      new Decimal(0),
    );
    const totalCogs = entries.reduce(
      (acc, e) => acc.plus(e.cogs),
      new Decimal(0),
    );
    const totalProfit = totalRevenue.minus(totalCogs);

    // Clasificación Pareto por Utilidad
    const profitClassMap = new Map<string, 'A' | 'B' | 'C'>();
    const sortedByProfit = [...entries].sort((a, b) =>
      b.grossProfit.minus(a.grossProfit).toNumber(),
    );
    let cumProfit = new Decimal(0);
    for (const e of sortedByProfit) {
      cumProfit = cumProfit.plus(Decimal.max(0, e.grossProfit));
      const pct = totalProfit.gt(0)
        ? cumProfit.dividedBy(totalProfit).times(100)
        : new Decimal(100);
      profitClassMap.set(
        e.productId,
        pct.lte(80) ? 'A' : pct.lte(95) ? 'B' : 'C',
      );
    }

    // Clasificación Pareto por Ingresos + Días de inventario disponible
    const sortedByRevenue = [...entries].sort((a, b) =>
      b.netRevenue.minus(a.netRevenue).toNumber(),
    );
    let cumRev = new Decimal(0);
    const paretoAbc: ParetoAbcItem[] = sortedByRevenue.map((e) => {
      cumRev = cumRev.plus(e.netRevenue);
      const cumRevPct = totalRevenue.gt(0)
        ? cumRev.dividedBy(totalRevenue).times(100)
        : new Decimal(100);
      const revClass: 'A' | 'B' | 'C' = cumRevPct.lte(80)
        ? 'A'
        : cumRevPct.lte(95)
          ? 'B'
          : 'C';

      const stockInfo = stockByProduct.get(e.productId);
      const dailyVelocity = e.unitsSold.dividedBy(periodDays);
      const daysRemaining =
        stockInfo && dailyVelocity.gt(0)
          ? Math.round(stockInfo.qty.dividedBy(dailyVelocity).toNumber())
          : null;

      const marginPct = e.netRevenue.gt(0)
        ? e.grossProfit.dividedBy(e.netRevenue).times(100)
        : new Decimal(0);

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

    // Inventario "Hueso": SKUs con stock físico > 0 y cero ventas en el periodo (RF-29)
    let deadStockValuation = new Decimal(0);
    const deadStockBoneInventory: Array<Record<string, unknown>> = [];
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
    deadStockBoneInventory.sort(
      (a, b) => Number(b.immobilizedCapital) - Number(a.immobilizedCapital),
    );

    const overallMargin = totalRevenue.gt(0)
      ? totalProfit.dividedBy(totalRevenue).times(100)
      : new Decimal(0);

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

  /**
   * RF-30 & CB-07: Consola de Banderas Rojas Antifraude (alertas activas + análisis conductual).
   */
  async getFraudRedFlagsReport(onlyUnresolved = true) {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [alerts, cartRemovalsByUser, negativeAdjustmentsByUser, voidedByUser] =
      await Promise.all([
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
              in: [KardexMovementType.AJUSTE_NEGATIVO, KardexMovementType.MERMA_CORTE],
            },
            createdAt: { gte: thirtyDaysAgo },
          },
          _count: { id: true },
          _sum: { totalCost: true },
        }),
        this.prisma.invoice.groupBy({
          by: ['cashierId'],
          where: {
            status: InvoiceStatus.ANULADA_PRE_TRANSMISION,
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
          totalCostImpact: new Decimal(
            r._sum.totalCost?.toString() ?? '0',
          ).toFixed(4),
        })),
        voidedInvoicesByCashier: voidedByUser.map((r) => ({
          cashierId: r.cashierId,
          voidedCount: r._count.id,
        })),
      },
    };
  }

  async resolveFraudAlert(
    actor: AuthenticatedUser,
    alertId: string,
    resolutionNotes: string,
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const alert = await this.prisma.fraudAlert.findUnique({
      where: { id: alertId },
    });
    if (!alert) {
      return err(domainError('NOT_FOUND', 'Alerta antifraude no encontrada.', 404));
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

    return ok(updated as unknown as Record<string, unknown>);
  }
}