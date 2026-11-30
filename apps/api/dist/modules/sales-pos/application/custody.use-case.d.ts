import { AuditLoggerPort, UnitOfWorkPort } from '../../../shared/application/ports';
import { DomainError } from '../../../shared/domain/domain-error';
import { Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { InventoryLedgerService } from '../../inventory/application/inventory-ledger.service';
import { AuthenticatedUser } from '../../security/domain/auth.types';
export interface IssueCustodyVoucherInput {
    invoiceId: string;
    pickedUpByName: string;
    pickedUpByDoc: string;
    signatureUrl?: string;
    items: Array<{
        invoiceItemId: string;
        qtyInBase: number;
    }>;
}
export declare class CustodyUseCase {
    private readonly prisma;
    private readonly ledger;
    private readonly uow;
    private readonly auditLogger;
    constructor(prisma: PrismaService, ledger: InventoryLedgerService, uow: UnitOfWorkPort, auditLogger: AuditLoggerPort);
    issuePartialDeliveryVoucher(actor: AuthenticatedUser, input: IssueCustodyVoucherInput, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    getPendingCustodyReport(params: {
        customerId?: string;
        maxStorageDays?: number;
    }): Promise<{
        invoiceId: string;
        fullNumber: string;
        issuedAt: string;
        storageDays: number;
        exceedsStoragePolicy: boolean;
        customer: {
            fullName: string;
            id: string;
            phone: string | null;
            taxId: string;
        };
        pendingItems: {
            invoiceItemId: string;
            productId: string;
            sku: string;
            productName: string;
            warehouseId: string;
            soldQtyInBase: string;
            deliveredQtyInBase: string;
            custodyPendingInBase: string;
        }[];
    }[]>;
}
