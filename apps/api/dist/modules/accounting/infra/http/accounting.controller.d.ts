import { Request } from 'express';
import { AuthenticatedUser } from '../../../security/domain/auth.types';
import { AccountingArApUseCase, AgingBucketsSummary } from '../../application/accounting-ar-ap.use-case';
import { PayAccountPayableDto, RegisterExpenseDto } from './dto/accounting.dto';
export declare class AccountingController {
    private readonly accounting;
    constructor(accounting: AccountingArApUseCase);
    registerExpense(actor: AuthenticatedUser, dto: RegisterExpenseDto, req: Request): Promise<Record<string, unknown>>;
    listExpenses(branchId?: string, costType?: string, from?: string, to?: string): Promise<{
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
        status: string;
        goodsReceiptId: string | null;
        supplierInvoiceNum: string;
        supplierId: string;
        dueDate: Date;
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
