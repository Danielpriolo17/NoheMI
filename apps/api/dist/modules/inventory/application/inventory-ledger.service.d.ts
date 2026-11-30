import { KardexMovementType } from '@prisma/client';
import { AuditLoggerPort, TransactionClient } from '../../../shared/application/ports';
import { Decimal } from '../../../shared/domain/decimal';
import { DomainError } from '../../../shared/domain/domain-error';
import { Result } from '../../../shared/domain/result';
export interface LockedBalanceRow {
    id: string;
    productId: string;
    warehouseId: string;
    physicalQty: string;
    availableQty: string;
    custodyQty: string;
    inTransitQty: string;
    averageCost: string;
    minStock: string;
    maxStock: string;
    salesBlocked: boolean;
}
export interface StockEntryCommand {
    productId: string;
    warehouseId: string;
    quantityInBase: Decimal;
    unitCost: Decimal;
    movementType: KardexMovementType;
    documentType: string;
    documentId: string;
    documentNumber: string;
    userId: string;
    recalculateCpp: boolean;
    notes?: string;
}
export interface StockExitCommand {
    productId: string;
    warehouseId: string;
    quantityInBase: Decimal;
    movementType: KardexMovementType;
    documentType: string;
    documentId: string;
    documentNumber: string;
    userId: string;
    moveToCustody?: boolean;
    fromCustody?: boolean;
    allowWhenSalesBlocked?: boolean;
    notes?: string;
}
export interface LedgerMutationResult {
    balanceId: string;
    productId: string;
    warehouseId: string;
    previousAvailableQty: Decimal;
    newAvailableQty: Decimal;
    newPhysicalQty: Decimal;
    newCustodyQty: Decimal;
    unitCostApplied: Decimal;
    newAverageCost: Decimal;
    kardexMovementId: string;
    stockAlert: 'LOW_STOCK' | 'OVER_STOCK' | null;
}
export declare class InventoryLedgerService {
    private readonly auditLogger;
    constructor(auditLogger: AuditLoggerPort);
    lockBalancesInOrder(tx: TransactionClient, pairs: Array<{
        productId: string;
        warehouseId: string;
    }>): Promise<Map<string, LockedBalanceRow>>;
    applyEntry(tx: TransactionClient, cmd: StockEntryCommand): Promise<Result<LedgerMutationResult, DomainError>>;
    applyExit(tx: TransactionClient, cmd: StockExitCommand): Promise<Result<LedgerMutationResult, DomainError>>;
    private evaluateStockThresholds;
}
