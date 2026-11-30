import { AuditLoggerPort, TransactionClient } from '../../../shared/application/ports';
import { Decimal } from '../../../shared/domain/decimal';
import { DomainError } from '../../../shared/domain/domain-error';
import { Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { AuthenticatedUser } from '../../security/domain/auth.types';
import { InventoryLedgerService } from './inventory-ledger.service';
export interface KitComponentDefinition {
    componentId: string;
    quantityInBase: number;
    priceWeightRatio: number;
}
export interface KitExplosionLine {
    componentId: string;
    componentSku: string;
    quantityDeducted: Decimal;
    proratedSaleRevenue: Decimal;
    realUnitCost: Decimal;
    kardexMovementId: string;
}
export declare class KitUseCase {
    private readonly prisma;
    private readonly ledger;
    private readonly auditLogger;
    constructor(prisma: PrismaService, ledger: InventoryLedgerService, auditLogger: AuditLoggerPort);
    configureKitComponents(actor: AuthenticatedUser, kitProductId: string, components: KitComponentDefinition[], ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    getDynamicAvailability(kitProductId: string, warehouseId: string): Promise<Result<Record<string, unknown>, DomainError>>;
    explodeKitInTransaction(tx: TransactionClient, params: {
        kitProductId: string;
        warehouseId: string;
        kitsSold: Decimal;
        totalKitSaleRevenue: Decimal;
        documentType: string;
        documentId: string;
        documentNumber: string;
        userId: string;
        moveToCustody?: boolean;
    }): Promise<Result<KitExplosionLine[], DomainError>>;
}
