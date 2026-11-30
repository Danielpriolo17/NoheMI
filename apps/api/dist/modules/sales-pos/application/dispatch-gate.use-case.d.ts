import { DispatchStatus } from '@prisma/client';
import { AuditLoggerPort, UnitOfWorkPort } from '../../../shared/application/ports';
import { DomainError } from '../../../shared/domain/domain-error';
import { Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { AuthenticatedUser } from '../../security/domain/auth.types';
export declare class DispatchGateUseCase {
    private readonly prisma;
    private readonly uow;
    private readonly auditLogger;
    constructor(prisma: PrismaService, uow: UnitOfWorkPort, auditLogger: AuditLoggerPort);
    assignRouteAndVehicle(actor: AuthenticatedUser, input: {
        dispatchOrderIds: string[];
        vehiclePlate: string;
        driverName: string;
        maxTruckCapacityTons: number;
        maxTruckVolumeM3: number;
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    updateDispatchStatus(actor: AuthenticatedUser, dispatchOrderId: string, input: {
        nextStatus: DispatchStatus;
        proofPhotoUrl?: string;
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    scanGatePass(actor: AuthenticatedUser, gatePassToken: string, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    reportPhantomStock(actor: AuthenticatedUser, input: {
        dispatchOrderId?: string;
        productId: string;
        warehouseId: string;
        notes: string;
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    listDispatchOrders(params: {
        status?: DispatchStatus;
        zone?: string;
    }): Promise<({
        invoice: {
            customer: {
                fullName: string;
                phone: string | null;
                taxId: string;
            };
            fullNumber: string;
            grandTotal: import("@prisma/client/runtime/client").Decimal;
        };
    } & {
        id: string;
        createdAt: Date;
        zone: string | null;
        status: import("@prisma/client").$Enums.DispatchStatus;
        invoiceId: string;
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
}
