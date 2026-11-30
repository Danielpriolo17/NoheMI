import { AuditLoggerPort } from '../../../shared/application/ports';
import { DomainError } from '../../../shared/domain/domain-error';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { AuthenticatedUser } from '../../security/domain/auth.types';
import { CreatePosInvoiceInput, PosInvoicingUseCase } from './pos-invoicing.use-case';
export interface OfflineSyncItemResult {
    idempotencyKey: string;
    status: 'SYNCED' | 'FAILED';
    invoiceId?: string;
    fullNumber?: string;
    idempotentReplay?: boolean;
    error?: DomainError;
}
export declare class OfflineContingencyUseCase {
    private readonly prisma;
    private readonly posInvoicing;
    private readonly auditLogger;
    constructor(prisma: PrismaService, posInvoicing: PosInvoicingUseCase, auditLogger: AuditLoggerPort);
    syncOfflineBatch(actor: AuthenticatedUser, batch: CreatePosInvoiceInput[], ipAddress?: string): Promise<{
        totalReceived: number;
        syncedCount: number;
        failedCount: number;
        results: OfflineSyncItemResult[];
    }>;
    transmitPendingElectronicInvoices(actor: AuthenticatedUser, branchId?: string, ipAddress?: string): Promise<{
        transmittedCount: number;
        transmitted: {
            invoiceId: string;
            fullNumber: string;
            cufe: string;
        }[];
    }>;
}
