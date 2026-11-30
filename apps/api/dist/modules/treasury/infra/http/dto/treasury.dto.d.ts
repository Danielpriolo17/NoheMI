import { PaymentMethod } from '@prisma/client';
export declare class OpenCashShiftDto {
    terminalId: string;
    openingFloat: number;
}
export declare class RegisterCashDropDto {
    amount: number;
    destination: 'BOVEDA' | 'CONSIGNACION' | 'CAJA_MENOR';
    receiverUsername: string;
    receiverPin: string;
}
declare class DenominationItemDto {
    denomination: number;
    quantity: number;
}
export declare class BlindCloseShiftDto {
    denominations: DenominationItemDto[];
    declaredCards: number;
    declaredTransfers: number;
    declaredChecks: number;
    toleranceAmount?: number;
}
declare class ReceiptAllocationItemDto {
    accountReceivableId: string;
    amount: number;
}
export declare class CreateCustomerReceiptDto {
    customerId: string;
    cashShiftId?: string;
    paymentMethod: PaymentMethod;
    amount: number;
    retentionAmount?: number;
    isAdvance?: boolean;
    referenceNumber?: string;
    allocations?: ReceiptAllocationItemDto[];
}
export {};
