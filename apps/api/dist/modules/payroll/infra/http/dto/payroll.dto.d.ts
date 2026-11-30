import { CommissionBasis } from '@prisma/client';
export declare class CreateEmployeeDto {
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
}
export declare class RecordAttendanceDto {
    employeeId: string;
    workDate: string;
    clockIn: string;
    clockOut?: string;
    overtimeHours?: number;
    noveltyType?: 'PERMISO' | 'INCAPACIDAD' | 'VACACIONES';
}
export declare class CreateEmployeeLoanDto {
    employeeId: string;
    totalAmount: number;
    installmentValue: number;
    reason: string;
}
export declare class GeneratePrePayrollDto {
    code: string;
    startDate: string;
    endDate: string;
    prorationFactor?: number;
}
export declare class UpdatePrePayrollSlipDto {
    otherDeductions: number;
    overtimeEarned?: number;
}
