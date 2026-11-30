import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { AdjustmentReasonCode } from '../../../application/transfers-counts.use-case';

const ADJUSTMENT_REASONS: AdjustmentReasonCode[] = [
  'MERMA',
  'ROTURA',
  'ROBO',
  'ERROR_DIGITACION',
];

export class CreateSupplierDto {
  @ApiProperty({ example: '900123456-1' })
  @IsString()
  @IsNotEmpty()
  taxId!: string;

  @ApiProperty({ example: 'Distribuidora Nacional de Cementos S.A.S.' })
  @IsString()
  @IsNotEmpty()
  businessName!: string;

  @ApiPropertyOptional({ example: 'Laura Gómez' })
  @IsOptional()
  @IsString()
  contactName?: string;

  @ApiPropertyOptional({ example: 'pedidos@cementos.co' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: '3001234567' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ example: 30 })
  @IsOptional()
  @IsInt()
  @Min(0)
  paymentTermDays?: number;

  @ApiPropertyOptional({ example: 5 })
  @IsOptional()
  @IsInt()
  @Min(0)
  leadTimeDays?: number;

  @ApiPropertyOptional({ example: 2.5 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50)
  earlyPayDiscount?: number;
}

class PurchaseOrderItemDto {
  @ApiProperty()
  @IsUUID()
  productId!: string;

  @ApiProperty({ example: 'RLL' })
  @IsString()
  @IsNotEmpty()
  uomCode!: string;

  @ApiProperty({ example: 10 })
  @IsNumber()
  @Min(0.0001)
  orderedQty!: number;

  @ApiProperty({ example: 220000 })
  @IsNumber()
  @Min(0)
  unitPrice!: number;
}

export class CreatePurchaseOrderDto {
  @ApiProperty()
  @IsUUID()
  supplierId!: string;

  @ApiProperty()
  @IsUUID()
  warehouseId!: string;

  @ApiPropertyOptional({ example: '2026-12-05T12:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  expectedAt?: string;

  @ApiProperty({ type: [PurchaseOrderItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PurchaseOrderItemDto)
  items!: PurchaseOrderItemDto[];
}

class BlindReceiptItemDto {
  @ApiProperty()
  @IsUUID()
  productId!: string;

  @ApiProperty({ example: 1000, description: 'Cantidad física contada en unidad base (ej. 10 rollos = 1000 m)' })
  @IsNumber()
  @Min(0)
  countedQtyInBase!: number;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  damagedQtyInBase?: number;

  @ApiPropertyOptional({ type: [String], example: ['SN-TAL-0001'] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  serialNumbers?: string[];
}

export class RegisterBlindReceiptDto {
  @ApiProperty()
  @IsUUID()
  purchaseOrderId!: string;

  @ApiProperty({ example: 'FAC-PROV-8891' })
  @IsString()
  @IsNotEmpty()
  supplierInvoiceNum!: string;

  @ApiPropertyOptional({ example: 150000 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  freightCost?: number;

  @ApiPropertyOptional({ example: 20000 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  insuranceCost?: number;

  @ApiProperty({ type: [BlindReceiptItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => BlindReceiptItemDto)
  items!: BlindReceiptItemDto[];
}

export class SetStockThresholdsDto {
  @ApiProperty()
  @IsUUID()
  productId!: string;

  @ApiProperty()
  @IsUUID()
  warehouseId!: string;

  @ApiProperty({ example: 100 })
  @IsNumber()
  @Min(0)
  minStock!: number;

  @ApiProperty({ example: 1000 })
  @IsNumber()
  @Min(0)
  maxStock!: number;
}

class TransferItemDto {
  @ApiProperty()
  @IsUUID()
  productId!: string;

  @ApiProperty({ example: 50 })
  @IsNumber()
  @Min(0.0001)
  quantityInBase!: number;
}

export class DispatchTransferDto {
  @ApiProperty()
  @IsUUID()
  originWarehouseId!: string;

  @ApiProperty()
  @IsUUID()
  destWarehouseId!: string;

  @ApiPropertyOptional({ example: 'Jorge Martínez' })
  @IsOptional()
  @IsString()
  driverName?: string;

  @ApiPropertyOptional({ example: 'KLM-456' })
  @IsOptional()
  @IsString()
  vehiclePlate?: string;

  @ApiProperty({ type: [TransferItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => TransferItemDto)
  items!: TransferItemDto[];
}

class ConfirmTransferItemDto {
  @ApiProperty()
  @IsUUID()
  productId!: string;

  @ApiProperty({ example: 50 })
  @IsNumber()
  @Min(0)
  receivedQtyInBase!: number;
}

export class ConfirmTransferReceiptDto {
  @ApiProperty({ type: [ConfirmTransferItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ConfirmTransferItemDto)
  items!: ConfirmTransferItemDto[];
}

export class OpenCycleCountDto {
  @ApiProperty()
  @IsUUID()
  warehouseId!: string;

  @ApiProperty({ example: 'ABC_A_PASILLO_01' })
  @IsString()
  @IsNotEmpty()
  scope!: string;

  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  productIds!: string[];
}

class BlindCountEntryDto {
  @ApiProperty()
  @IsUUID()
  productId!: string;

  @ApiProperty({ example: 98.5 })
  @IsNumber()
  @Min(0)
  countedQty!: number;

  @ApiPropertyOptional({ enum: ADJUSTMENT_REASONS })
  @IsOptional()
  @IsIn(ADJUSTMENT_REASONS)
  adjustmentReason?: AdjustmentReasonCode;
}

export class SubmitBlindCountDto {
  @ApiProperty({ enum: [1, 2], example: 1 })
  @IsIn([1, 2])
  passNumber!: 1 | 2;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  toleranceUnits?: number;

  @ApiProperty({ type: [BlindCountEntryDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => BlindCountEntryDto)
  counts!: BlindCountEntryDto[];
}

export class ApproveCycleCountDto {
  @ApiProperty({ enum: ADJUSTMENT_REASONS, example: 'ERROR_DIGITACION' })
  @IsIn(ADJUSTMENT_REASONS)
  defaultReason!: AdjustmentReasonCode;
}