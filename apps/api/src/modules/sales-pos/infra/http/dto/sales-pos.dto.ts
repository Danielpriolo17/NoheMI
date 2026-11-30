import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  CustomerSegment,
  InvoiceDeliveryMode,
  PaymentMethod,
} from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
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

export class CreatePriceListDto {
  @ApiProperty({ example: 'LP-CONTRATISTA' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ example: 'Lista Preferencial Contratistas y Maestros de Obra' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiProperty({ enum: CustomerSegment })
  @IsEnum(CustomerSegment)
  segment!: CustomerSegment;
}

export class UpsertPriceListItemDto {
  @ApiProperty()
  @IsUUID()
  productId!: string;

  @ApiProperty({ example: 100, description: 'Cantidad mínima en unidad base para aplicar esta escala' })
  @IsNumber()
  @Min(0.0001)
  minQuantity!: number;

  @ApiProperty({ example: 2950 })
  @IsNumber()
  @Min(0)
  unitPrice!: number;

  @ApiProperty({ example: 5 })
  @IsNumber()
  @Min(0)
  @Max(50)
  maxDiscountPct!: number;
}

class AuthorizedPickupDto {
  @ApiProperty({ example: '1067890123' })
  @IsString()
  @IsNotEmpty()
  documentNumber!: string;

  @ApiProperty({ example: 'Maestro Luis Herrera' })
  @IsString()
  @IsNotEmpty()
  fullName!: string;
}

class DeliveryAddressDto {
  @ApiProperty({ example: 'Obra Edificio Alameda' })
  @IsString()
  @IsNotEmpty()
  label!: string;

  @ApiProperty({ example: 'Calle 41 #12-30' })
  @IsString()
  @IsNotEmpty()
  address!: string;

  @ApiPropertyOptional({ example: 'NORTE' })
  @IsOptional()
  @IsString()
  zone?: string;
}

export class CreateCustomerDto {
  @ApiProperty({ example: '901445566-2' })
  @IsString()
  @IsNotEmpty()
  taxId!: string;

  @ApiProperty({ example: 'Constructora del Sinú S.A.S.' })
  @IsString()
  @IsNotEmpty()
  fullName!: string;

  @ApiProperty({ enum: CustomerSegment, default: CustomerSegment.MOSTRADOR })
  @IsEnum(CustomerSegment)
  segment!: CustomerSegment;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  priceListId?: string;

  @ApiPropertyOptional({ example: 'compras@constructorasinu.co' })
  @IsOptional()
  @IsEmail()
  email?: string;

  @ApiPropertyOptional({ example: '3105551234' })
  @IsOptional()
  @IsString()
  phone?: string;

  @ApiPropertyOptional({ example: 25000000 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  creditLimit?: number;

  @ApiPropertyOptional({ example: 30 })
  @IsOptional()
  @IsInt()
  @Min(0)
  creditTermDays?: number;

  @ApiPropertyOptional({ example: 5 })
  @IsOptional()
  @IsInt()
  @Min(0)
  gracePeriodDays?: number;

  @ApiPropertyOptional({ type: [AuthorizedPickupDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AuthorizedPickupDto)
  authorizedPickups?: AuthorizedPickupDto[];

  @ApiPropertyOptional({ type: [DeliveryAddressDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => DeliveryAddressDto)
  deliveryAddresses?: DeliveryAddressDto[];
}

class QuoteLineDto {
  @ApiProperty()
  @IsUUID()
  productId!: string;

  @ApiProperty()
  @IsUUID()
  warehouseId!: string;

  @ApiProperty({ example: 'M' })
  @IsString()
  @IsNotEmpty()
  uomCode!: string;

  @ApiProperty({ example: 25.5 })
  @IsNumber()
  @Min(0.0001)
  quantity!: number;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(50)
  discountPercent?: number;
}

export class CreateQuoteOrPresaleDto {
  @ApiProperty()
  @IsUUID()
  customerId!: string;

  @ApiPropertyOptional({ example: 'Torre B - Instalación Eléctrica' })
  @IsOptional()
  @IsString()
  projectName?: string;

  @ApiProperty({ example: 7 })
  @IsInt()
  @Min(1)
  validDays!: number;

  @ApiProperty({ enum: ['COTIZACION', 'PREVENTA'], example: 'PREVENTA' })
  @IsIn(['COTIZACION', 'PREVENTA'])
  mode!: 'COTIZACION' | 'PREVENTA';

  @ApiProperty({ type: [QuoteLineDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => QuoteLineDto)
  items!: QuoteLineDto[];
}

class PosInvoiceItemDto {
  @ApiProperty()
  @IsUUID()
  productId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  warehouseId?: string;

  @ApiProperty({ example: 'M' })
  @IsString()
  @IsNotEmpty()
  uomCode!: string;

  @ApiProperty({ example: 12.5 })
  @IsNumber()
  @Min(0.0001)
  quantity!: number;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(80)
  discountPercent?: number;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  serialNumbers?: string[];
}

class PosPaymentDto {
  @ApiProperty({ enum: PaymentMethod, example: PaymentMethod.EFECTIVO })
  @IsEnum(PaymentMethod)
  method!: PaymentMethod;

  @ApiProperty({ example: 50000 })
  @IsNumber()
  @Min(0.01)
  amount!: number;

  @ApiPropertyOptional({ example: 'Bancolombia' })
  @IsOptional()
  @IsString()
  bankName?: string;

  @ApiPropertyOptional({ example: 'TRF-20261130-9912' })
  @IsOptional()
  @IsString()
  referenceNumber?: string;
}

export class CreatePosInvoiceDto {
  @ApiProperty({ example: 'pos01-20261130-0001', description: 'Clave única idempotente para reintentos offline (CB-01)' })
  @IsString()
  @IsNotEmpty()
  idempotencyKey!: string;

  @ApiProperty()
  @IsUUID()
  terminalId!: string;

  @ApiProperty()
  @IsUUID()
  customerId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  sellerId?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  quoteId?: string;

  @ApiProperty({ enum: InvoiceDeliveryMode, default: InvoiceDeliveryMode.RETIRO_INMEDIATO })
  @IsEnum(InvoiceDeliveryMode)
  deliveryMode!: InvoiceDeliveryMode;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isContingency?: boolean;

  @ApiPropertyOptional({ example: 'Calle 41 #12-30 Obra Alameda' })
  @IsOptional()
  @IsString()
  deliveryAddress?: string;

  @ApiPropertyOptional({ example: 'NORTE' })
  @IsOptional()
  @IsString()
  deliveryZone?: string;

  @ApiPropertyOptional({ example: 0 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  freightFee?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  discountOverrideToken?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  creditOverrideToken?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  overrideReferenceId?: string;

  @ApiProperty({ type: [PosInvoiceItemDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PosInvoiceItemDto)
  items!: PosInvoiceItemDto[];

  @ApiProperty({ type: [PosPaymentDto] })
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PosPaymentDto)
  payments!: PosPaymentDto[];
}

export class LogCartItemRemovalDto {
  @ApiProperty()
  @IsUUID()
  terminalId!: string;

  @ApiProperty()
  @IsUUID()
  cashShiftId!: string;

  @ApiProperty()
  @IsUUID()
  productId!: string;

  @ApiProperty({ example: 'CAB-THHN-12-NEG' })
  @IsString()
  @IsNotEmpty()
  sku!: string;

  @ApiProperty({ example: 5 })
  @IsNumber()
  @Min(0.0001)
  quantity!: number;

  @ApiProperty({ example: 3200 })
  @IsNumber()
  @Min(0)
  unitPrice!: number;

  @ApiPropertyOptional({ example: 'Cliente desistió del artículo' })
  @IsOptional()
  @IsString()
  reason?: string;
}