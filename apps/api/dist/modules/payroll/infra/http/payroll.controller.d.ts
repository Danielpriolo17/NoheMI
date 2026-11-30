import { Request } from 'express';
import { AuthenticatedUser } from '../../../security/domain/auth.types';
import { CommissionStatement, PayrollUseCase } from '../../application/payroll.use-case';
import { CreateEmployeeDto, CreateEmployeeLoanDto, GeneratePrePayrollDto, RecordAttendanceDto, UpdatePrePayrollSlipDto } from './dto/payroll.dto';
export declare class PayrollController {
    private readonly payroll;
    constructor(payroll: PayrollUseCase);
    createEmployee(actor: AuthenticatedUser, dto: CreateEmployeeDto, req: Request): Promise<Record<string, unknown>>;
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
    recordAttendance(actor: AuthenticatedUser, dto: RecordAttendanceDto, req: Request): Promise<Record<string, unknown>>;
    createLoan(actor: AuthenticatedUser, dto: CreateEmployeeLoanDto, req: Request): Promise<Record<string, unknown>>;
    getCommissions(employeeId: string, startDate: string, endDate: string): Promise<CommissionStatement>;
    generatePrePayroll(actor: AuthenticatedUser, dto: GeneratePrePayrollDto, req: Request): Promise<Record<string, unknown>>;
    updateSlip(actor: AuthenticatedUser, slipId: string, dto: UpdatePrePayrollSlipDto, req: Request): Promise<Record<string, unknown>>;
    closePeriod(actor: AuthenticatedUser, payrollPeriodId: string, req: Request): Promise<Record<string, unknown>>;
}
