import { AuditLoggerPort, UnitOfWorkPort } from '../../../shared/application/ports';
import { DomainError } from '../../../shared/domain/domain-error';
import { Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { AuthenticatedUser } from '../../security/domain/auth.types';
import { InventoryLedgerService } from './inventory-ledger.service';
export interface CreateSupplierInput {
    taxId: string;
    businessName: string;
    contactName?: string;
    email?: string;
    phone?: string;
    paymentTermDays?: number;
    leadTimeDays?: number;
    earlyPayDiscount?: number;
}
export interface CreatePurchaseOrderInput {
    supplierId: string;
    warehouseId: string;
    expectedAt?: string;
    items: Array<{
        productId: string;
        uomCode: string;
        orderedQty: number;
        unitPrice: number;
    }>;
}
export interface BlindGoodsReceiptInput {
    purchaseOrderId: string;
    supplierInvoiceNum: string;
    freightCost?: number;
    insuranceCost?: number;
    items: Array<{
        productId: string;
        countedQtyInBase: number;
        damagedQtyInBase?: number;
        serialNumbers?: string[];
    }>;
}
export interface MarginErosionWarning {
    productId: string;
    sku: string;
    newAverageCost: string;
    currentSalePrice: string;
    resultingMarginPct: string;
    minMarginPct: string;
    suggestedSalePrice: string;
}
export declare class ProcurementUseCase {
    private readonly prisma;
    private readonly ledger;
    private readonly uow;
    private readonly auditLogger;
    constructor(prisma: PrismaService, ledger: InventoryLedgerService, uow: UnitOfWorkPort, auditLogger: AuditLoggerPort);
    createSupplier(actor: AuthenticatedUser, input: CreateSupplierInput, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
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
    createPurchaseOrder(actor: AuthenticatedUser, input: CreatePurchaseOrderInput, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    approvePurchaseOrder(actor: AuthenticatedUser, purchaseOrderId: string, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    getPurchaseOrderView(actor: AuthenticatedUser, purchaseOrderId: string): Promise<Result<never, DomainError> | Result<{
        id: string;
        orderNumber: string;
        status: import("@prisma/client").$Enums.PurchaseOrderStatus;
        supplier: {
            id: string;
            taxId: string;
            businessName: string;
        };
        warehouse: {
            id: string;
            name: string;
            code: string;
        };
        expectedAt: Date | null;
        blindMode: boolean;
        items: {
            productId: string;
            sku: string;
            name: string;
            baseUom: {
                name: string;
                code: string;
            };
            requiresSerial: boolean;
            barcodes: {
                barcode: string;
                isPrimary: boolean;
            }[];
        }[];
    }, never> | Result<{
        blindMode: boolean;
        warehouse: {
            id: string;
            name: string;
            code: string;
        };
        supplier: {
            id: string;
            taxId: string;
            businessName: string;
        };
        items: ({
            product: {
                id: string;
                name: string;
                sku: string;
                requiresSerial: boolean;
                baseUom: {
                    name: string;
                    code: string;
                };
                barcodes: {
                    barcode: string;
                    isPrimary: boolean;
                }[];
            };
        } & {
            id: string;
            orderedQty: import("@prisma/client/runtime/client").Decimal;
            productId: string;
            uomCode: string;
            factorToBase: import("@prisma/client/runtime/client").Decimal;
            unitPrice: import("@prisma/client/runtime/client").Decimal;
            purchaseOrderId: string;
            receivedQty: import("@prisma/client/runtime/client").Decimal;
        })[];
        id: string;
        createdAt: Date;
        warehouseId: string;
        createdBy: string;
        status: import("@prisma/client").$Enums.PurchaseOrderStatus;
        subtotal: import("@prisma/client/runtime/client").Decimal;
        taxTotal: import("@prisma/client/runtime/client").Decimal;
        supplierId: string;
        approvedBy: string | null;
        orderNumber: string;
        expectedAt: Date | null;
        total: import("@prisma/client/runtime/client").Decimal;
    }, never>>;
    registerBlindReceipt(actor: AuthenticatedUser, input: BlindGoodsReceiptInput, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    approveDiscrepantReceipt(actor: AuthenticatedUser, goodsReceiptId: string, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    private postApprovedReceiptInTx;
}
