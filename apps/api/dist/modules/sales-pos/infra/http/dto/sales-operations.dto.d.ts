import { DispatchStatus } from '@prisma/client';
import { RefundDestinationType } from '../../../application/returns-credit-notes.use-case';
import { CreatePosInvoiceDto } from './sales-pos.dto';
declare class CustodyItemDto {
    invoiceItemId: string;
    qtyInBase: number;
}
export declare class IssueCustodyVoucherDto {
    pickedUpByName: string;
    pickedUpByDoc: string;
    signatureUrl?: string;
    items: CustodyItemDto[];
}
export declare class AssignRouteManifestDto {
    dispatchOrderIds: string[];
    vehiclePlate: string;
    driverName: string;
    maxTruckCapacityTons: number;
    maxTruckVolumeM3: number;
}
export declare class UpdateDispatchStatusDto {
    nextStatus: DispatchStatus;
    proofPhotoUrl?: string;
}
export declare class ScanGatePassDto {
    gatePassToken: string;
}
export declare class ReportPhantomStockDto {
    dispatchOrderId?: string;
    productId: string;
    warehouseId: string;
    notes: string;
}
export declare class VoidInvoiceDto {
    reason: string;
    supervisorOverrideToken: string;
}
declare class CreditNoteLineDto {
    invoiceItemId: string;
    returnQtyInBase: number;
    returnToDamaged?: boolean;
}
export declare class CreateCreditNoteDto {
    invoiceId: string;
    reason: string;
    isCustodyCancelOnly: boolean;
    refundDestination: RefundDestinationType;
    warehouseVerifiedByUserId?: string;
    refundOverrideToken?: string;
    creditNoteResolutionId?: string;
    items: CreditNoteLineDto[];
}
export declare class OfflineSyncBatchDto {
    invoices: CreatePosInvoiceDto[];
}
export {};
