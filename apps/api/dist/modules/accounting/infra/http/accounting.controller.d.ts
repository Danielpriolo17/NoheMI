import { Request } from 'express';
import { AuthenticatedUser } from '../../../security/domain/auth.types';
import { AccountingArApUseCase, AgingBucketsSummary } from '../../application/accounting-ar-ap.use-case';
import { PayAccountPayableDto, RegisterExpenseDto } from './dto/accounting.dto';
export declare class AccountingController {
    private readonly accounting;
    constructor(accounting: AccountingArApUseCase);
    registerExpense(actor: AuthenticatedUser, dto: RegisterExpenseDto, req: Request): Promise<Record<string, unknown>>;
    listExpenses(branchId?: string, costType?: string, from?: string, to?: string): Promise<{
        category: string;
        id: string;
        branchId: string;
        createdAt: Date;
        costType: string;
        thirdPartyTaxId: string;
        thirdPartyName: string;
        supplierInvoiceNum: string;
        sourceFund: string;
        amount: import("@prisma/client/runtime/client").Decimal;
        taxAmount: import("@prisma/client/runtime/client").Decimal;
        supportFileUrl: string | null;
        createdBy: string;
        expenseDate: Date;
    }[]>;
    getArAging(customerId?: string): Promise<{
        summary: AgingBucketsSummary;
        items: Array<Record<string, unknown>>;
    }>;
    syncOverdueBlocks(actor: AuthenticatedUser, req: Request): Promise<{
        newlyBlockedCount: number;
        blockedCustomerIds: string[];
    }>;
    listAp(supplierId?: string): Promise<{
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
        supplierInvoiceNum: string;
        dueDate: Date;
        status: string;
        supplierId: string;
        goodsReceiptId: string | null;
        earlyPayDeadline: Date | null;
    }[]>;
    payAp(actor: AuthenticatedUser, accountPayableId: string, dto: PayAccountPayableDto, req: Request): Promise<Record<string, unknown>>;
    getProjectedCashFlow(horizonDaysRaw?: string): Promise<{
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
