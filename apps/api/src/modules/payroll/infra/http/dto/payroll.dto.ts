import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CommissionBasis } from '@prisma/client';
import {
  IsDateString,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

export class CreateEmployeeDto {
  @ApiProperty()
  @IsUUID()
  branchId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiProperty({ example: '1067901234' })
  @IsString()
  @IsNotEmpty()
  documentNumber!: string;

  @ApiProperty({ example: 'Andrea López' })
  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @ApiProperty({ example: 'Asesor Comercial Mostrador' })
  @IsString()
  @IsNotEmpty()
  position!: string;

  @ApiProperty({ example: 'INDEFINIDO' })
  @IsString()
  @IsNotEmpty()
  contractType!: string;

  @ApiProperty({ example: 1800000 })
  @IsNumber()
  @Min(1)
  baseSalary!: number;

  @ApiPropertyOptional({ enum: CommissionBasis, default: CommissionBasis.VENTA_RECAUDADA })
  @IsOptional()
  @IsEnum(CommissionBasis)
  commissionBasis?: CommissionBasis;

  @ApiPropertyOptional({ example: 1.5 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(30)
  commissionRate?: number;

  @ApiProperty({ example: '2026-01-15T00:00:00.000Z' })
  @IsDateString()
  hiredAt!: string;
}

export class RecordAttendanceDto {
  @ApiProperty()
  @IsUUID()
  employeeId!: string;

  @ApiProperty({ example: '2026-11-30' })
  @IsDateString()
  workDate!: string;

  @ApiProperty({ example: '2026-11-30T07:00:00.000Z' })
  @IsDateString()
  clockIn!: string;

  @ApiPropertyOptional({ example: '2026-11-30T17:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  clockOut?: string;

  @ApiPropertyOptional({ example: 2 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  overtimeHours?: number;

  @ApiPropertyOptional({ enum: ['PERMISO', 'INCAPACIDAD', 'VACACIONES'] })
  @IsOptional()
  @IsIn(['PERMISO', 'INCAPACIDAD', 'VACACIONES'])
  noveltyType?: 'PERMISO' | 'INCAPACIDAD' | 'VACACIONES';
}

export class CreateEmployeeLoanDto {
  @ApiProperty()
  @IsUUID()
  employeeId!: string;

  @ApiProperty({ example: 600000 })
  @IsNumber()
  @Min(1)
  totalAmount!: number;

  @ApiProperty({ example: 150000 })
  @IsNumber()
  @Min(1)
  installmentValue!: number;

  @ApiProperty({ example: 'Calamidad doméstica — 4 cuotas' })
  @IsString()
  @IsNotEmpty()
  reason!: string;
}

export class GeneratePrePayrollDto {
  @ApiProperty({ example: 'NOM-2026-11-Q2' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ example: '2026-11-16T00:00:00.000Z' })
  @IsDateString()
  startDate!: string;

  @ApiProperty({ example: '2026-11-30T23:59:59.000Z' })
  @IsDateString()
  endDate!: string;

  @ApiPropertyOptional({ example: 0.5, description: '0.5 quincenal, 1.0 mensual' })
  @IsOptional()
  @IsNumber()
  @Min(0.1)
  @Max(1)
  prorationFactor?: number;
}

export class UpdatePrePayrollSlipDto {
  @ApiProperty({ example: 25000, description: 'Descuentos autorizados (ej. faltante de caja comprobado)' })
  @IsNumber()
  @Min(0)
  otherDeductions!: number;

  @ApiPropertyOptional({ example: 45000 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  overtimeEarned?: number;
}