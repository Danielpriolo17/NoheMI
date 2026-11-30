import { AuditLoggerPort } from '../../../shared/application/ports';
import { DomainError } from '../../../shared/domain/domain-error';
import { Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { AuthenticatedUser } from '../../security/domain/auth.types';
export declare class PeriodClosingUseCase {
    private readonly prisma;
    private readonly auditLogger;
    constructor(prisma: PrismaService, auditLogger: AuditLoggerPort);
    closeAccountingPeriod(actor: AuthenticatedUser, input: {
        year: number;
        month: number;
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    buildFiscalAuxiliaryPackage(year: number, month: number): Promise<{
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
    listPeriods(): Promise<{
        id: string;
        createdAt: Date;
        year: number;
        month: number;
        isClosed: boolean;
        closedBy: string | null;
        closedAt: Date | null;
    }[]>;
}
