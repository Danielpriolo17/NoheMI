import { AuditLoggerPort, UnitOfWorkPort } from '../../../shared/application/ports';
import { DomainError } from '../../../shared/domain/domain-error';
import { Result } from '../../../shared/domain/result';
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
export declare class AccountingArApUseCase {
    private readonly prisma;
    private readonly uow;
    private readonly auditLogger;
    constructor(prisma: PrismaService, uow: UnitOfWorkPort, auditLogger: AuditLoggerPort);
    registerExpense(actor: AuthenticatedUser, input: {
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
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    listExpenses(params: {
        branchId?: string;
        costType?: string;
        from?: string;
        to?: string;
    }): Promise<{
        branchId: string;
        category: string;
        id: string;
        createdAt: Date;
        supplierInvoiceNum: string;
        createdBy: string;
        taxAmount: import("@prisma/client/runtime/client").Decimal;
        amount: import("@prisma/client/runtime/client").Decimal;
        costType: string;
        thirdPartyTaxId: string;
        thirdPartyName: string;
        sourceFund: string;
        supportFileUrl: string | null;
        expenseDate: Date;
    }[]>;
    getAccountsReceivableAging(customerId?: string): Promise<{
        summary: AgingBucketsSummary;
        items: Array<Record<string, unknown>>;
    }>;
    syncOverdueCustomerBlocks(actor: AuthenticatedUser, ipAddress?: string): Promise<{
        newlyBlockedCount: number;
        blockedCustomerIds: string[];
    }>;
    listAccountsPayable(supplierId?: string): Promise<{
        originalAmount: string;
        balanceAmount: string;
        earlyDiscountAvailable: boolean;
        potentialEarlyPaySavings: string;
        supplier: {
            id: string;
            taxId: string;
            businessName: string;
            earlyPayDiscount: import("@prisma/client/runtime/client").Decimal;
        };
        id: string;
        createdAt: Date;
        status: string;
        goodsReceiptId: string | null;
        supplierInvoiceNum: string;
        supplierId: string;
        dueDate: Date;
        earlyPayDeadline: Date | null;
    }[]>;
    payAccountPayable(actor: AuthenticatedUser, accountPayableId: string, input: {
        paymentAmount: number;
        applyEarlyPayDiscount?: boolean;
        paymentReference: string;
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    getProjectedCashFlow(horizonDays?: number): Promise<{
        horizonDays: number;
        generatedAt: string;
        totalExpectedInflows: string;
        totalScheduledOutflows: string;
        netProjectedLiquidity: string;
        weeklyProjection: {
            weekStart: string;
            expectedInflows: string;
            scheduledOutflows: string;
            netWeeklyCashFlow: string;
        }[];
    }>;
}
