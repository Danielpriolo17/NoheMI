import { AuditLoggerPort, UnitOfWorkPort } from '../../../shared/application/ports';
import { DomainError } from '../../../shared/domain/domain-error';
import { Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { AuthenticatedUser } from '../../security/domain/auth.types';
import { InventoryLedgerService } from './inventory-ledger.service';
export interface ConversionPreviewOutput {
    productId: string;
    sku: string;
    requestedQty: string;
    requestedUom: string;
    baseUom: string;
    factorToBase: string;
    convertedBaseQty: string;
    estimatedUnitCostInRequestedUom: string;
    availableInBase: string;
    equivalentPacksAvailable: Array<{
        uomCode: string;
        uomName: string;
        quantity: string;
    }>;
}
export declare class UomShrinkageUseCase {
    private readonly prisma;
    private readonly ledger;
    private readonly uow;
    private readonly auditLogger;
    constructor(prisma: PrismaService, ledger: InventoryLedgerService, uow: UnitOfWorkPort, auditLogger: AuditLoggerPort);
    convertToBase(params: {
        productId: string;
        warehouseId?: string;
        uomCode: string;
        quantity: number;
    }): Promise<Result<ConversionPreviewOutput, DomainError>>;
    registerCuttingShrinkage(actor: AuthenticatedUser, input: {
        productId: string;
        warehouseId: string;
        shrinkageQtyInBase: number;
        notes: string;
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
}
