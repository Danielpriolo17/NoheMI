import { CashShiftStatus } from '@prisma/client';
import { Request } from 'express';
import { AuthenticatedUser } from '../../../security/domain/auth.types';
import { CashShiftUseCase } from '../../application/cash-shift.use-case';
import { CustomerReceiptsUseCase } from '../../application/customer-receipts.use-case';
import { BlindCloseShiftDto, CreateCustomerReceiptDto, OpenCashShiftDto, RegisterCashDropDto } from './dto/treasury.dto';
export declare class TreasuryController {
    private readonly cashShift;
    private readonly receipts;
    constructor(cashShift: CashShiftUseCase, receipts: CustomerReceiptsUseCase);
    openShift(actor: AuthenticatedUser, dto: OpenCashShiftDto, req: Request): Promise<Record<string, unknown>>;
    listShifts(branchId?: string, terminalId?: string, status?: CashShiftStatus): Promise<({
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
            receivedBy: string;
            cashShiftId: string;
            destination: string;
            amount: import("@prisma/client/runtime/client").Decimal;
            handedBy: string;
        }[];
    } & {
        branchId: string;
        terminalId: string;
        expectedCash: import("@prisma/client/runtime/client").Decimal | null;
        expectedCards: import("@prisma/client/runtime/client").Decimal | null;
        expectedTransfers: import("@prisma/client/runtime/client").Decimal | null;
        expectedChecks: import("@prisma/client/runtime/client").Decimal | null;
        cashDifference: import("@prisma/client/runtime/client").Decimal | null;
        id: string;
        status: import("@prisma/client").$Enums.CashShiftStatus;
        cashierId: string;
        closedAt: Date | null;
        openingFloat: import("@prisma/client/runtime/client").Decimal;
        declaredCash: import("@prisma/client/runtime/client").Decimal | null;
        declaredCards: import("@prisma/client/runtime/client").Decimal | null;
        declaredTransfers: import("@prisma/client/runtime/client").Decimal | null;
        declaredChecks: import("@prisma/client/runtime/client").Decimal | null;
        openedAt: Date;
    })[]>;
    getSafetyStatus(actor: AuthenticatedUser, shiftId: string): Promise<Record<string, unknown>>;
    registerCashDrop(actor: AuthenticatedUser, shiftId: string, dto: RegisterCashDropDto, req: Request): Promise<Record<string, unknown>>;
    closeShiftBlind(actor: AuthenticatedUser, shiftId: string, dto: BlindCloseShiftDto, req: Request): Promise<Record<string, unknown>>;
    confirmTransfer(actor: AuthenticatedUser, paymentId: string, req: Request): Promise<Record<string, unknown>>;
    registerCustomerReceipt(actor: AuthenticatedUser, dto: CreateCustomerReceiptDto, req: Request): Promise<Record<string, unknown>>;
}
