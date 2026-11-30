import { CommissionBasis } from '@prisma/client';
import { AuditLoggerPort, UnitOfWorkPort } from '../../../shared/application/ports';
import { DomainError } from '../../../shared/domain/domain-error';
import { Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { AuthenticatedUser } from '../../security/domain/auth.types';
export interface CommissionInvoiceDetail {
    invoiceId: string;
    fullNumber: string;
    issuedAt: string;
    commissionableBase: string;
    creditNotesDeducted: string;
    netCommissionableBase: string;
    commissionAmount: string;
}
export interface CommissionStatement {
    employeeId: string;
    fullName: string;
    basis: CommissionBasis;
    commissionRatePct: string;
    periodStart: string;
    periodEnd: string;
    grossCommissionableBase: string;
    creditNotesTotal: string;
    netCommissionAmount: string;
    details: CommissionInvoiceDetail[];
}
export declare class PayrollUseCase {
    private readonly prisma;
    private readonly uow;
    private readonly auditLogger;
    private static readonly DEFAULT_LEGAL_DEDUCTION_PCT;
    private static readonly MAX_DEDUCTION_RATIO_PCT;
    private static readonly OVERTIME_SURCHARGE_MULTIPLIER;
    constructor(prisma: PrismaService, uow: UnitOfWorkPort, auditLogger: AuditLoggerPort);
    createEmployee(actor: AuthenticatedUser, input: {
        branchId: string;
        userId?: string;
        documentNumber: string;
        fullName: string;
        position: string;
        contractType: string;
        baseSalary: number;
        commissionBasis?: CommissionBasis;
        commissionRate?: number;
        hiredAt: string;
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    listEmployees(actor: AuthenticatedUser, branchId?: string): Promise<({
        branch: {
            name: string;
            code: string;
        };
        loans: {
            id: string;
            isActive: boolean;
            createdAt: Date;
            reason: string;
            totalAmount: import("@prisma/client/runtime/client").Decimal;
            employeeId: string;
            remainingAmount: import("@prisma/client/runtime/client").Decimal;
            installmentValue: import("@prisma/client/runtime/client").Decimal;
        }[];
    } & {
        id: string;
        branchId: string;
        isActive: boolean;
        userId: string | null;
        fullName: string;
        documentNumber: string;
        position: string;
        contractType: string;
        baseSalary: import("@prisma/client/runtime/client").Decimal;
        commissionBasis: import("@prisma/client").$Enums.CommissionBasis;
        commissionRate: import("@prisma/client/runtime/client").Decimal;
        hiredAt: Date;
    })[]>;
    recordAttendance(actor: AuthenticatedUser, input: {
        employeeId: string;
        workDate: string;
        clockIn: string;
        clockOut?: string;
        overtimeHours?: number;
        noveltyType?: 'PERMISO' | 'INCAPACIDAD' | 'VACACIONES';
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    createEmployeeLoan(actor: AuthenticatedUser, input: {
        employeeId: string;
        totalAmount: number;
        installmentValue: number;
        reason: string;
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    calculateEmployeeCommissions(employeeId: string, startDate: Date, endDate: Date): Promise<Result<CommissionStatement, DomainError>>;
    generatePrePayroll(actor: AuthenticatedUser, input: {
        code: string;
        startDate: string;
        endDate: string;
        prorationFactor?: number;
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    updatePrePayrollSlip(actor: AuthenticatedUser, slipId: string, input: {
        otherDeductions: number;
        overtimeEarned?: number;
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    closePayrollPeriod(actor: AuthenticatedUser, payrollPeriodId: string, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
}
