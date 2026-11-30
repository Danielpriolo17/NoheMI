import { AuditLoggerPort } from '../../../shared/application/ports';
import { DomainError } from '../../../shared/domain/domain-error';
import { Result } from '../../../shared/domain/result';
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
export declare class BiAnalyticsUseCase {
    private readonly prisma;
    private readonly auditLogger;
    constructor(prisma: PrismaService, auditLogger: AuditLoggerPort);
    getExecutiveDashboard(params: {
        branchId?: string;
        from?: string;
        to?: string;
    }): Promise<{
        period: {
            from: string;
            to: string;
        };
        branchId: string;
        kpis: {
            invoiceCount: number;
            grossSales: string;
            creditNotesTotal: string;
            netSales: string;
            averageTicket: string;
            operatingExpenses: string;
            openCashShifts: number;
            pendingDispatches: number;
            overdueReceivablesCount: number;
            overdueReceivablesAmount: string;
            lowStockAlertsCount: number;
            unresolvedFraudAlerts: number;
        };
        paymentMethodBreakdown: {
            method: import("@prisma/client").$Enums.PaymentMethod;
            transactions: number;
            amount: string;
        }[];
    }>;
    getProfitabilityAndAbcReport(params: {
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
    }>;
    getFraudRedFlagsReport(onlyUnresolved?: boolean): Promise<{
        activeAlertsCount: number;
        alerts: {
            id: string;
            branchId: string | null;
            createdAt: Date;
            payload: import("@prisma/client/runtime/client").JsonValue | null;
            userId: string | null;
            ruleCode: string;
            severity: import("@prisma/client").$Enums.FraudSeverity;
            description: string;
            isResolved: boolean;
            resolvedBy: string | null;
        }[];
        behavioralRedFlagsLast30Days: {
            cartItemRemovalsByCashier: {
                userId: string | null;
                removalsCount: number;
            }[];
            negativeAdjustmentsByUser: {
                userId: string;
                adjustmentsCount: number;
                totalCostImpact: string;
            }[];
            voidedInvoicesByCashier: {
                cashierId: string;
                voidedCount: number;
            }[];
        };
    }>;
    resolveFraudAlert(actor: AuthenticatedUser, alertId: string, resolutionNotes: string, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
}
