import { PaymentMethod } from '@prisma/client';
import { AuditLoggerPort, UnitOfWorkPort } from '../../../shared/application/ports';
import { DomainError } from '../../../shared/domain/domain-error';
import { Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { AuthenticatedUser } from '../../security/domain/auth.types';
export interface CreateCustomerReceiptInput {
    customerId: string;
    cashShiftId?: string;
    paymentMethod: PaymentMethod;
    amount: number;
    retentionAmount?: number;
    isAdvance?: boolean;
    referenceNumber?: string;
    allocations?: Array<{
        accountReceivableId: string;
        amount: number;
    }>;
}
export declare class CustomerReceiptsUseCase {
    private readonly prisma;
    private readonly uow;
    private readonly auditLogger;
    constructor(prisma: PrismaService, uow: UnitOfWorkPort, auditLogger: AuditLoggerPort);
    registerReceipt(actor: AuthenticatedUser, input: CreateCustomerReceiptInput, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
}
