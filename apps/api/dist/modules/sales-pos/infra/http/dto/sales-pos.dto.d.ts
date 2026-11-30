import { CustomerSegment, InvoiceDeliveryMode, PaymentMethod } from '@prisma/client';
export declare class CreatePriceListDto {
    code: string;
    name: string;
    segment: CustomerSegment;
}
export declare class UpsertPriceListItemDto {
    productId: string;
    minQuantity: number;
    unitPrice: number;
    maxDiscountPct: number;
}
declare class AuthorizedPickupDto {
    documentNumber: string;
    fullName: string;
}
declare class DeliveryAddressDto {
    label: string;
    address: string;
    zone?: string;
}
export declare class CreateCustomerDto {
    taxId: string;
    fullName: string;
    segment: CustomerSegment;
    priceListId?: string;
    email?: string;
    phone?: string;
    creditLimit?: number;
    creditTermDays?: number;
    gracePeriodDays?: number;
    authorizedPickups?: AuthorizedPickupDto[];
    deliveryAddresses?: DeliveryAddressDto[];
}
declare class QuoteLineDto {
    productId: string;
    warehouseId: string;
    uomCode: string;
    quantity: number;
    discountPercent?: number;
}
export declare class CreateQuoteOrPresaleDto {
    customerId: string;
    projectName?: string;
    validDays: number;
    mode: 'COTIZACION' | 'PREVENTA';
    items: QuoteLineDto[];
}
declare class PosInvoiceItemDto {
    productId: string;
    warehouseId?: string;
    uomCode: string;
    quantity: number;
    discountPercent?: number;
    serialNumbers?: string[];
}
declare class PosPaymentDto {
    method: PaymentMethod;
    amount: number;
    bankName?: string;
    referenceNumber?: string;
}
export declare class CreatePosInvoiceDto {
    idempotencyKey: string;
    terminalId: string;
    customerId: string;
    sellerId?: string;
    quoteId?: string;
    deliveryMode: InvoiceDeliveryMode;
    isContingency?: boolean;
    deliveryAddress?: string;
    deliveryZone?: string;
    freightFee?: number;
    discountOverrideToken?: string;
    creditOverrideToken?: string;
    overrideReferenceId?: string;
    items: PosInvoiceItemDto[];
    payments: PosPaymentDto[];
}
export declare class LogCartItemRemovalDto {
    terminalId: string;
    cashShiftId: string;
    productId: string;
    sku: string;
    quantity: number;
    unitPrice: number;
    reason?: string;
}
export {};
