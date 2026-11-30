import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { PaymentMethod } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class OpenCashShiftDto {
  @ApiProperty()
  @IsUUID()
  terminalId!: string;

  @ApiProperty({ example: 300000 })
  @IsNumber()
  @Min(0)
  openingFloat!: number;
}

export class RegisterCashDropDto {
  @ApiProperty({ example: 2000000 })
  @IsNumber()
  @Min(1)
  amount!: number;

  @ApiProperty({ enum: ['BOVEDA', 'CONSIGNACION', 'CAJA_MENOR'], example: 'BOVEDA' })
  @IsIn(['BOVEDA', 'CONSIGNACION', 'CAJA_MENOR'])
  destination!: 'BOVEDA' | 'CONSIGNACION' | 'CAJA_MENOR';

  @ApiProperty({ example: 'admin' })
  @IsString()
  @IsNotEmpty()
  receiverUsername!: string;

  @ApiProperty({ example: '987654' })
  @IsString()
  @MinLength(4)
  receiverPin!: string;
}

class DenominationItemDto {
  @ApiProperty({ example: 50000 })
  @IsNumber()
  @Min(50)
  denomination!: number;

  @ApiProperty({ example: 12 })
  @IsInt()
  @Min(0)
  quantity!: number;
}

export class BlindCloseShiftDto {
  @ApiProperty({ type: [DenominationItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => DenominationItemDto)
  denominations!: DenominationItemDto[];

  @ApiProperty({ example: 450000 })
  @IsNumber()
  @Min(0)
  declaredCards!: number;

  @ApiProperty({ example: 800000 })
  @IsNumber()
  @Min(0)
  declaredTransfers!: number;

  @ApiProperty({ example: 0 })
  @IsNumber()
  @Min(0)
  declaredChecks!: number;

  @ApiPropertyOptional({ example: 5000 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  toleranceAmount?: number;
}

class ReceiptAllocationItemDto {
  @ApiProperty()
  @IsUUID()
  accountReceivableId!: string;

  @ApiProperty({ example: 500000 })
  @IsNumber()
  @Min(0.01)
  amount!: number;
}

export class CreateCustomerReceiptDto {
  @ApiProperty()
  @IsUUID()
  customerId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  cashShiftId?: string;

  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.TRANSFERENCIA })
  @IsEnum(PaymentMethod)
  paymentMethod!: PaymentMethod;

  @ApiProperty({ example: 1500000 })
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @ApiPropertyOptional({ example: 37500 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  retentionAmount?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isAdvance?: boolean;

  @ApiPropertyOptional({ example: 'TRF-CARTERA-001' })
  @IsOptional()
  @IsString()
  referenceNumber?: string;

  @ApiPropertyOptional({ type: [ReceiptAllocationItemDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReceiptAllocationItemDto)
  allocations?: ReceiptAllocationItemDto[];
}