import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
} from 'class-validator';

export class RegisterExpenseDto {
  @ApiProperty()
  @IsUUID()
  branchId!: string;

  @ApiProperty({ example: 'COMBUSTIBLE_FLOTA' })
  @IsString()
  @IsNotEmpty()
  category!: string;

  @ApiProperty({ enum: ['FIJO', 'VARIABLE'], example: 'VARIABLE' })
  @IsIn(['FIJO', 'VARIABLE'])
  costType!: 'FIJO' | 'VARIABLE';

  @ApiProperty({ example: '890900608-9' })
  @IsString()
  @IsNotEmpty()
  thirdPartyTaxId!: string;

  @ApiProperty({ example: 'Estación de Servicio El Sinú' })
  @IsString()
  @IsNotEmpty()
  thirdPartyName!: string;

  @ApiProperty({ example: 'FE-COMB-4512' })
  @IsString()
  @IsNotEmpty()
  supplierInvoiceNum!: string;

  @ApiProperty({ enum: ['BANCO', 'CAJA_MENOR'], example: 'CAJA_MENOR' })
  @IsIn(['BANCO', 'CAJA_MENOR'])
  sourceFund!: 'BANCO' | 'CAJA_MENOR';

  @ApiProperty({ example: 180000 })
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  taxAmount?: number;

  @ApiPropertyOptional({ example: 'https://storage.nohemi.local/expenses/fe-4512.pdf' })
  @IsOptional()
  @IsString()
  supportFileUrl?: string;

  @ApiProperty({ example: '2026-11-30T15:00:00.000Z' })
  @IsDateString()
  expenseDate!: string;
}

export class PayAccountPayableDto {
  @ApiProperty({ example: 1200000 })
  @IsNumber()
  @Min(0.01)
  paymentAmount!: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  applyEarlyPayDiscount?: boolean;

  @ApiProperty({ example: 'EGR-BANCO-2026-089' })
  @IsString()
  @IsNotEmpty()
  paymentReference!: string;
}