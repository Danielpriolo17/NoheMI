import { DomainError } from '../../../shared/domain/domain-error';
import { Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
export interface ReorderSuggestionRow {
    productId: string;
    sku: string;
    productName: string;
    warehouseId: string;
    warehouseCode: string;
    availableQty: string;
    minStock: string;
    maxStock: string;
    suggestedOrderQty: string;
    salesBlocked: boolean;
}
export declare class KardexSerialsUseCase {
    private readonly prisma;
    constructor(prisma: PrismaService);
    getKardex(params: {
        productId: string;
        warehouseId?: string;
        from?: string;
        to?: string;
        limit?: number;
    }): Promise<{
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
    setStockThresholds(input: {
        productId: string;
        warehouseId: string;
        minStock: number;
        maxStock: number;
    }): Promise<Result<Record<string, unknown>, DomainError>>;
    traceSerial(serialNumber: string): Promise<Result<Record<string, unknown>, DomainError>>;
}
