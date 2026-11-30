import { Request } from 'express';
import { AuthenticatedUser } from '../../../../security/domain/auth.types';
import { BiAnalyticsUseCase, ParetoAbcItem } from '../../bi-analytics.use-case';
import { PeriodClosingUseCase } from '../../period-closing.use-case';
import { CloseAccountingPeriodDto, ResolveFraudAlertDto } from './dto/bi-audit.dto';
export declare class BiAuditController {
    private readonly biAnalytics;
    private readonly periodClosing;
    constructor(biAnalytics: BiAnalyticsUseCase, periodClosing: PeriodClosingUseCase);
    getDashboard(branchId?: string, from?: string, to?: string): Promise<{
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
    getProfitabilityAbc(branchId?: string, from?: string, to?: string): Promise<{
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
    getFraudRedFlags(onlyUnresolvedRaw?: string): Promise<{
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
    resolveAlert(actor: AuthenticatedUser, alertId: string, dto: ResolveFraudAlertDto, req: Request): Promise<Record<string, unknown>>;
    listPeriods(): Promise<{
        id: string;
        createdAt: Date;
        year: number;
        month: number;
        isClosed: boolean;
        closedBy: string | null;
        closedAt: Date | null;
    }[]>;
    getFiscalPackage(year: string, month: string): Promise<{
        period: string;
        summary: {
            invoicesCount: number;
            salesSubtotal: string;
            salesVatGenerated: string;
            salesRetentions: string;
            creditNotesTotal: string;
            purchasesLandedTotal: string;
            operatingExpensesTotal: string;
            closingInventoryValuation: string;
        };
        salesAuxiliaryCsv: string;
    }>;
    closePeriod(actor: AuthenticatedUser, dto: CloseAccountingPeriodDto, req: Request): Promise<Record<string, unknown>>;
}
