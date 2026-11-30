import { DispatchStatus } from '@prisma/client';
import { Request } from 'express';
import { AuthenticatedUser } from '../../../security/domain/auth.types';
import { CustodyUseCase } from '../../application/custody.use-case';
import { DispatchGateUseCase } from '../../application/dispatch-gate.use-case';
import { OfflineContingencyUseCase, OfflineSyncItemResult } from '../../application/offline-contingency.use-case';
import { ReturnsCreditNotesUseCase } from '../../application/returns-credit-notes.use-case';
import { AssignRouteManifestDto, CreateCreditNoteDto, IssueCustodyVoucherDto, OfflineSyncBatchDto, ReportPhantomStockDto, ScanGatePassDto, UpdateDispatchStatusDto, VoidInvoiceDto } from './dto/sales-operations.dto';
export declare class SalesOperationsController {
    private readonly custody;
    private readonly dispatchGate;
    private readonly returnsCn;
    private readonly offlineSync;
    constructor(custody: CustodyUseCase, dispatchGate: DispatchGateUseCase, returnsCn: ReturnsCreditNotesUseCase, offlineSync: OfflineContingencyUseCase);
    issueCustodyVoucher(actor: AuthenticatedUser, invoiceId: string, dto: IssueCustodyVoucherDto, req: Request): Promise<Record<string, unknown>>;
    getPendingCustody(customerId?: string, maxStorageDaysRaw?: string): Promise<{
        invoiceId: string;
        fullNumber: string;
        issuedAt: string;
        storageDays: number;
        exceedsStoragePolicy: boolean;
        customer: {
            id: string;
            phone: string | null;
            fullName: string;
            taxId: string;
        };
        pendingItems: {
            invoiceItemId: string;
            productId: string;
            sku: string;
            productName: string;
            warehouseId: string;
            soldQtyInBase: string;
            deliveredQtyInBase: string;
            custodyPendingInBase: string;
        }[];
    }[]>;
    listDispatches(status?: DispatchStatus, zone?: string): Promise<({
        invoice: {
            customer: {
                phone: string | null;
                fullName: string;
                taxId: string;
            };
            fullNumber: string;
            grandTotal: import("@prisma/client/runtime/client").Decimal;
        };
    } & {
        id: string;
        createdAt: Date;
        zone: string | null;
        invoiceId: string;
        status: import("@prisma/client").$Enums.DispatchStatus;
        orderNumber: string;
        driverName: string | null;
        vehiclePlate: string | null;
        deliveryAddress: string;
        totalWeightKg: import("@prisma/client/runtime/client").Decimal;
        totalVolumeM3: import("@prisma/client/runtime/client").Decimal;
        freightFee: import("@prisma/client/runtime/client").Decimal;
        gatePassToken: string;
        gatePassBurnedAt: Date | null;
        gateCheckedBy: string | null;
        proofPhotoUrl: string | null;
        deliveredAt: Date | null;
    })[]>;
    assignRoute(actor: AuthenticatedUser, dto: AssignRouteManifestDto, req: Request): Promise<Record<string, unknown>>;
    updateDispatchStatus(actor: AuthenticatedUser, dispatchOrderId: string, dto: UpdateDispatchStatusDto, req: Request): Promise<Record<string, unknown>>;
    scanGatePass(actor: AuthenticatedUser, dto: ScanGatePassDto, req: Request): Promise<Record<string, unknown>>;
    reportPhantomStock(actor: AuthenticatedUser, dto: ReportPhantomStockDto, req: Request): Promise<Record<string, unknown>>;
    voidInvoice(actor: AuthenticatedUser, invoiceId: string, dto: VoidInvoiceDto, req: Request): Promise<Record<string, unknown>>;
    issueCreditNote(actor: AuthenticatedUser, dto: CreateCreditNoteDto, req: Request): Promise<Record<string, unknown>>;
    syncOfflineBatch(actor: AuthenticatedUser, dto: OfflineSyncBatchDto, req: Request): Promise<{
        totalReceived: number;
        syncedCount: number;
        failedCount: number;
        results: OfflineSyncItemResult[];
    }>;
    transmitPending(actor: AuthenticatedUser, branchId?: string, req?: Request): Promise<{
        transmittedCount: number;
        transmitted: {
            invoiceId: string;
            fullNumber: string;
            cufe: string;
        }[];
    }>;
}
