import { AuditLoggerPort, UnitOfWorkPort } from '../../../shared/application/ports';
import { DomainError } from '../../../shared/domain/domain-error';
import { Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { InventoryLedgerService } from '../../inventory/application/inventory-ledger.service';
import { FiscalSequenceService } from '../../security/application/fiscal-sequence.service';
import { SupervisorOverrideUseCase } from '../../security/application/supervisor-override.use-case';
import { AuthenticatedUser } from '../../security/domain/auth.types';
export type RefundDestinationType = 'CARTERA' | 'SALDO_A_FAVOR' | 'EFECTIVO' | 'TRANSFERENCIA';
export interface CreateCreditNoteInput {
    invoiceId: string;
    reason: string;
    isCustodyCancelOnly: boolean;
    refundDestination: RefundDestinationType;
    warehouseVerifiedByUserId?: string;
    refundOverrideToken?: string;
    creditNoteResolutionId?: string;
    items: Array<{
        invoiceItemId: string;
        returnQtyInBase: number;
        returnToDamaged?: boolean;
    }>;
}
export declare class ReturnsCreditNotesUseCase {
    private readonly prisma;
    private readonly ledger;
    private readonly fiscalSequence;
    private readonly overrideUseCase;
    private readonly uow;
    private readonly auditLogger;
    constructor(prisma: PrismaService, ledger: InventoryLedgerService, fiscalSequence: FiscalSequenceService, overrideUseCase: SupervisorOverrideUseCase, uow: UnitOfWorkPort, auditLogger: AuditLoggerPort);
    voidPreTransmissionInvoice(actor: AuthenticatedUser, input: {
        invoiceId: string;
        reason: string;
        supervisorOverrideToken: string;
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    issueCreditNote(actor: AuthenticatedUser, input: CreateCreditNoteInput, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
}
