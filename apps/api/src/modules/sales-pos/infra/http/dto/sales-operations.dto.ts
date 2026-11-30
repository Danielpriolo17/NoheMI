import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { DispatchStatus } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { RefundDestinationType } from '../../../application/returns-credit-notes.use-case';
import { CreatePosInvoiceDto } from './sales-pos.dto';

const REFUND_DESTINATIONS: RefundDestinationType[] = [
  'CARTERA',
  'SALDO_A_FAVOR',
  'EFECTIVO',
  'TRANSFERENCIA',
];

class CustodyItemDto {
  @ApiProperty()
  @IsUUID()
  invoiceItemId!: string;

  @ApiProperty({ example: 50 })
  @IsNumber()
  @Min(0.0001)
  qtyInBase!: number;
}

export class IssueCustodyVoucherDto {
  @ApiProperty({ example: 'Maestro Luis Herrera' })
  @IsString()
  @IsNotEmpty()
  pickedUpByName!: string;

  @ApiProperty({ example: '1067890123' })
  @IsString()
  @IsNotEmpty()
  pickedUpByDoc!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  signatureUrl?: string;

  @ApiProperty({ type: [CustodyItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CustodyItemDto)
  items!: CustodyItemDto[];
}

export class AssignRouteManifestDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  dispatchOrderIds!: string[];

  @ApiProperty({ example: 'TRK-890' })
  @IsString()
  @IsNotEmpty()
  vehiclePlate!: string;

  @ApiProperty({ example: 'Pedro Morales' })
  @IsString()
  @IsNotEmpty()
  driverName!: string;

  @ApiProperty({ example: 10, description: 'Capacidad máxima del camión en toneladas' })
  @IsNumber()
  @Min(0.1)
  maxTruckCapacityTons!: number;

  @ApiProperty({ example: 25, description: 'Capacidad máxima del camión en m³' })
  @IsNumber()
  @Min(0.1)
  maxTruckVolumeM3!: number;
}

export class UpdateDispatchStatusDto {
  @ApiProperty({ enum: DispatchStatus })
  @IsEnum(DispatchStatus)
  nextStatus!: DispatchStatus;

  @ApiPropertyOptional({ example: 'https://storage.nohemi.local/pod/dsp-001.jpg' })
  @IsOptional()
  @IsString()
  proofPhotoUrl?: string;
}

export class ScanGatePassDto {
  @ApiProperty({ example: 'GATE-FE-1-A1B2C3D4' })
  @IsString()
  @IsNotEmpty()
  gatePassToken!: string;
}

export class ReportPhantomStockDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  dispatchOrderId?: string;

  @ApiProperty()
  @IsUUID()
  productId!: string;

  @ApiProperty()
  @IsUUID()
  warehouseId!: string;

  @ApiProperty({ example: 'Sistema mostraba 5 unidades, estante vacío al alistar pedido' })
  @IsString()
  @MinLength(5)
  notes!: string;
}

export class VoidInvoiceDto {
  @ApiProperty({ example: 'Error en selección de cliente antes de transmitir a DIAN' })
  @IsString()
  @MinLength(5)
  reason!: string;

  @ApiProperty({ description: 'Token emitido por /auth/supervisor-override con actionCode VOID_PRE_TRANSMISSION_INVOICE' })
  @IsString()
  @IsNotEmpty()
  supervisorOverrideToken!: string;
}

class CreditNoteLineDto {
  @ApiProperty()
  @IsUUID()
  invoiceItemId!: string;

  @ApiProperty({ example: 10 })
  @IsNumber()
  @Min(0.0001)
  returnQtyInBase!: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  returnToDamaged?: boolean;
}

export class CreateCreditNoteDto {
  @ApiProperty()
  @IsUUID()
  invoiceId!: string;

  @ApiProperty({ example: 'Cliente desiste de retirar saldo pendiente en custodia' })
  @IsString()
  @MinLength(5)
  reason!: string;

  @ApiProperty({ default: false })
  @IsBoolean()
  isCustodyCancelOnly!: boolean;

  @ApiProperty({ enum: REFUND_DESTINATIONS })
  @IsIn(REFUND_DESTINATIONS)
  refundDestination!: RefundDestinationType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  warehouseVerifiedByUserId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  refundOverrideToken?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  creditNoteResolutionId?: string;

  @ApiProperty({ type: [CreditNoteLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreditNoteLineDto)
  items!: CreditNoteLineDto[];
}

export class OfflineSyncBatchDto {
  @ApiProperty({ type: [CreatePosInvoiceDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => CreatePosInvoiceDto)
  invoices!: CreatePosInvoiceDto[];
}