import { Request } from 'express';
import { AuthenticatedUser } from '../../../security/domain/auth.types';
import { KardexSerialsUseCase, ReorderSuggestionRow } from '../../application/kardex-serials.use-case';
import { ProcurementUseCase } from '../../application/procurement.use-case';
import { TransfersCountsUseCase } from '../../application/transfers-counts.use-case';
import { ApproveCycleCountDto, ConfirmTransferReceiptDto, CreatePurchaseOrderDto, CreateSupplierDto, DispatchTransferDto, OpenCycleCountDto, RegisterBlindReceiptDto, SetStockThresholdsDto, SubmitBlindCountDto } from './dto/inventory-operations.dto';
export declare class InventoryOperationsController {
    private readonly procurement;
    private readonly kardexSerials;
    private readonly transfersCounts;
    constructor(procurement: ProcurementUseCase, kardexSerials: KardexSerialsUseCase, transfersCounts: TransfersCountsUseCase);
    createSupplier(actor: AuthenticatedUser, dto: CreateSupplierDto, req: Request): Promise<Record<string, unknown>>;
    listSuppliers(): Promise<{
        id: string;
        isActive: boolean;
        createdAt: Date;
        phone: string | null;
        email: string | null;
        taxId: string;
        businessName: string;
        contactName: string | null;
        paymentTermDays: number;
        leadTimeDays: number;
        earlyPayDiscount: import("@prisma/client/runtime/client").Decimal;
    }[]>;
    createPurchaseOrder(actor: AuthenticatedUser, dto: CreatePurchaseOrderDto, req: Request): Promise<Record<string, unknown>>;
    approvePurchaseOrder(actor: AuthenticatedUser, id: string, req: Request): Promise<Record<string, unknown>>;
    getPurchaseOrder(actor: AuthenticatedUser, id: string): Promise<unknown>;
    registerBlindReceipt(actor: AuthenticatedUser, dto: RegisterBlindReceiptDto, req: Request): Promise<Record<string, unknown>>;
    approveReceipt(actor: AuthenticatedUser, id: string, req: Request): Promise<Record<string, unknown>>;
    getKardex(productId: string, warehouseId?: string, from?: string, to?: string, limitRaw?: string): Promise<{
        balances: ({
            warehouse: {
                name: string;
                code: string;
            };
        } & {
            id: string;
            updatedAt: Date;
            warehouseId: string;
            averageCost: import("@prisma/client/runtime/client").Decimal;
            productId: string;
            physicalQty: import("@prisma/client/runtime/client").Decimal;
            availableQty: import("@prisma/client/runtime/client").Decimal;
            custodyQty: import("@prisma/client/runtime/client").Decimal;
            inTransitQty: import("@prisma/client/runtime/client").Decimal;
            minStock: import("@prisma/client/runtime/client").Decimal;
            maxStock: import("@prisma/client/runtime/client").Decimal;
            salesBlocked: boolean;
        })[];
        movements: ({
            warehouse: {
                name: string;
                code: string;
            };
            user: {
                username: string;
                fullName: string;
            };
        } & {
            id: string;
            documentType: string;
            createdAt: Date;
            warehouseId: string;
            userId: string;
            unitCost: import("@prisma/client/runtime/client").Decimal;
            totalCost: import("@prisma/client/runtime/client").Decimal;
            productId: string;
            movementType: import("@prisma/client").$Enums.KardexMovementType;
            quantityDelta: import("@prisma/client/runtime/client").Decimal;
            previousQty: import("@prisma/client/runtime/client").Decimal;
            newQty: import("@prisma/client/runtime/client").Decimal;
            documentId: string;
            documentNumber: string;
            notes: string | null;
        })[];
    }>;
    getReorderSuggestions(warehouseId?: string): Promise<ReorderSuggestionRow[]>;
    setThresholds(dto: SetStockThresholdsDto): Promise<Record<string, unknown>>;
    traceSerial(serialNumber: string): Promise<Record<string, unknown>>;
    dispatchTransfer(actor: AuthenticatedUser, dto: DispatchTransferDto, req: Request): Promise<Record<string, unknown>>;
    confirmTransfer(actor: AuthenticatedUser, id: string, dto: ConfirmTransferReceiptDto, req: Request): Promise<Record<string, unknown>>;
    listOverdueTransfers(maxHoursRaw?: string): Promise<({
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
    openCycleCount(actor: AuthenticatedUser, dto: OpenCycleCountDto, req: Request): Promise<Record<string, unknown>>;
    submitBlindCount(actor: AuthenticatedUser, id: string, dto: SubmitBlindCountDto, req: Request): Promise<Record<string, unknown>>;
    approveCycleCount(actor: AuthenticatedUser, id: string, dto: ApproveCycleCountDto, req: Request): Promise<Record<string, unknown>>;
}
