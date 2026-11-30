import { AuditLoggerPort, UnitOfWorkPort } from '../../../shared/application/ports';
import { DomainError } from '../../../shared/domain/domain-error';
import { Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { AuthenticatedUser } from '../../security/domain/auth.types';
import { InventoryLedgerService } from './inventory-ledger.service';
export type AdjustmentReasonCode = 'MERMA' | 'ROTURA' | 'ROBO' | 'ERROR_DIGITACION';
export declare class TransfersCountsUseCase {
    private readonly prisma;
    private readonly ledger;
    private readonly uow;
    private readonly auditLogger;
    constructor(prisma: PrismaService, ledger: InventoryLedgerService, uow: UnitOfWorkPort, auditLogger: AuditLoggerPort);
    dispatchTransfer(actor: AuthenticatedUser, input: {
        originWarehouseId: string;
        destWarehouseId: string;
        driverName?: string;
        vehiclePlate?: string;
        items: Array<{
            productId: string;
            quantityInBase: number;
        }>;
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    confirmTransferReceipt(actor: AuthenticatedUser, transferId: string, receivedItems: Array<{
        productId: string;
        receivedQtyInBase: number;
    }>, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    listOverdueTransfers(maxHoursInTransit?: number): Promise<({
        items: {
            id: string;
            productId: string;
            receivedQty: import("@prisma/client/runtime/client").Decimal;
            transferId: string;
            sentQty: import("@prisma/client/runtime/client").Decimal;
        }[];
        originWarehouse: {
            name: string;
            code: string;
        };
        destWarehouse: {
            name: string;
            code: string;
        };
    } & {
        id: string;
        status: import("@prisma/client").$Enums.TransferStatus;
        receivedBy: string | null;
        transferNumber: string;
        driverName: string | null;
        vehiclePlate: string | null;
        dispatchedBy: string;
        dispatchedAt: Date;
        receivedAt: Date | null;
        originWarehouseId: string;
        destWarehouseId: string;
    })[]>;
    openCycleCount(actor: AuthenticatedUser, input: {
        warehouseId: string;
        scope: string;
        productIds: string[];
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    submitBlindCount(actor: AuthenticatedUser, cycleCountId: string, input: {
        passNumber: 1 | 2;
        toleranceUnits?: number;
        counts: Array<{
            productId: string;
            countedQty: number;
            adjustmentReason?: AdjustmentReasonCode;
        }>;
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    approveAndPostAdjustments(actor: AuthenticatedUser, cycleCountId: string, defaultReason: AdjustmentReasonCode, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
}
