import { AdjustmentReasonCode } from '../../../application/transfers-counts.use-case';
export declare class CreateSupplierDto {
    taxId: string;
    businessName: string;
    contactName?: string;
    email?: string;
    phone?: string;
    paymentTermDays?: number;
    leadTimeDays?: number;
    earlyPayDiscount?: number;
}
declare class PurchaseOrderItemDto {
    productId: string;
    uomCode: string;
    orderedQty: number;
    unitPrice: number;
}
export declare class CreatePurchaseOrderDto {
    supplierId: string;
    warehouseId: string;
    expectedAt?: string;
    items: PurchaseOrderItemDto[];
}
declare class BlindReceiptItemDto {
    productId: string;
    countedQtyInBase: number;
    damagedQtyInBase?: number;
    serialNumbers?: string[];
}
export declare class RegisterBlindReceiptDto {
    purchaseOrderId: string;
    supplierInvoiceNum: string;
    freightCost?: number;
    insuranceCost?: number;
    items: BlindReceiptItemDto[];
}
export declare class SetStockThresholdsDto {
    productId: string;
    warehouseId: string;
    minStock: number;
    maxStock: number;
}
declare class TransferItemDto {
    productId: string;
    quantityInBase: number;
}
export declare class DispatchTransferDto {
    originWarehouseId: string;
    destWarehouseId: string;
    driverName?: string;
    vehiclePlate?: string;
    items: TransferItemDto[];
}
declare class ConfirmTransferItemDto {
    productId: string;
    receivedQtyInBase: number;
}
export declare class ConfirmTransferReceiptDto {
    items: ConfirmTransferItemDto[];
}
export declare class OpenCycleCountDto {
    warehouseId: string;
    scope: string;
    productIds: string[];
}
declare class BlindCountEntryDto {
    productId: string;
    countedQty: number;
    adjustmentReason?: AdjustmentReasonCode;
}
export declare class SubmitBlindCountDto {
    passNumber: 1 | 2;
    toleranceUnits?: number;
    counts: BlindCountEntryDto[];
}
export declare class ApproveCycleCountDto {
    defaultReason: AdjustmentReasonCode;
}
export {};
