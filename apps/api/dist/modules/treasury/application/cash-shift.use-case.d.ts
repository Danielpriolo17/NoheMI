import { CashShiftStatus } from '@prisma/client';
import { AuditLoggerPort, UnitOfWorkPort } from '../../../shared/application/ports';
import { DomainError } from '../../../shared/domain/domain-error';
import { Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { AuthenticatedUser } from '../../security/domain/auth.types';
import { PasswordHasherPort, SecurityRepositoryPort } from '../../security/domain/security.ports';
export interface DenominationCountInput {
    denomination: number;
    quantity: number;
}
export interface BlindCloseShiftInput {
    cashShiftId: string;
    denominations: DenominationCountInput[];
    declaredCards: number;
    declaredTransfers: number;
    declaredChecks: number;
    toleranceAmount?: number;
}
export declare class CashShiftUseCase {
    private readonly prisma;
    private readonly uow;
    private readonly auditLogger;
    private readonly securityRepo;
    private readonly hasher;
    private static readonly DEFAULT_DISCREPANCY_TOLERANCE;
    constructor(prisma: PrismaService, uow: UnitOfWorkPort, auditLogger: AuditLoggerPort, securityRepo: SecurityRepositoryPort, hasher: PasswordHasherPort);
    openShift(actor: AuthenticatedUser, input: {
        terminalId: string;
        openingFloat: number;
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    getShiftSafetyStatus(actor: AuthenticatedUser, cashShiftId: string): Promise<Result<Record<string, unknown>, DomainError>>;
    registerCashDrop(actor: AuthenticatedUser, input: {
        cashShiftId: string;
        amount: number;
        destination: 'BOVEDA' | 'CONSIGNACION' | 'CAJA_MENOR';
        receiverUsername: string;
        receiverPin: string;
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    closeShiftBlind(actor: AuthenticatedUser, input: BlindCloseShiftInput, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    confirmBankTransfer(actor: AuthenticatedUser, paymentId: string, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    listShifts(params: {
        branchId?: string;
        terminalId?: string;
        status?: CashShiftStatus;
    }): Promise<({
        terminal: {
            name: string;
            code: string;
        };
        cashier: {
            username: string;
            fullName: string;
        };
        drops: {
            id: string;
            createdAt: Date;
            amount: import("@prisma/client/runtime/client").Decimal;
            cashShiftId: string;
            receivedBy: string;
            destination: string;
            handedBy: string;
        }[];
    } & {
        id: string;
        branchId: string;
        terminalId: string;
        expectedCash: import("@prisma/client/runtime/client").Decimal | null;
        expectedCards: import("@prisma/client/runtime/client").Decimal | null;
        expectedTransfers: import("@prisma/client/runtime/client").Decimal | null;
        expectedChecks: import("@prisma/client/runtime/client").Decimal | null;
        cashDifference: import("@prisma/client/runtime/client").Decimal | null;
        closedAt: Date | null;
        status: import("@prisma/client").$Enums.CashShiftStatus;
        cashierId: string;
        openingFloat: import("@prisma/client/runtime/client").Decimal;
        declaredCash: import("@prisma/client/runtime/client").Decimal | null;
        declaredCards: import("@prisma/client/runtime/client").Decimal | null;
        declaredTransfers: import("@prisma/client/runtime/client").Decimal | null;
        declaredChecks: import("@prisma/client/runtime/client").Decimal | null;
        openedAt: Date;
    })[]>;
    private computeTheoreticalTotals;
}
