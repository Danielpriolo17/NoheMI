import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class CreateCategoryDto {
  @ApiProperty({ example: 'CAT-ELEC' })
  @IsString()
  @IsNotEmpty()
  code!: string;

  @ApiProperty({ example: 'Cables y Conductores Eléctricos' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  parentId?: string;

  @ApiProperty({ example: 2.0, description: 'Tope porcentual mensual de merma técnica por corte (CB-05)' })
  @IsNumber()
  @Min(0)
  @Max(25)
  maxShrinkagePercent!: number;

  @ApiProperty({ example: 15.0, description: 'Margen mínimo permitido sobre CPP (RF-12)' })
  @IsNumber()
  @Min(0)
  @Max(95)
  minMarginPercent!: number;
}

export class CreateBrandDto {
  @ApiProperty({ example: 'CENTELSA' })
  @IsString()
  @IsNotEmpty()
  name!: string;
}

class ProductBarcodeItemDto {
  @ApiProperty({ example: '7701234567890' })
  @IsString()
  @IsNotEmpty()
  barcode!: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}

class ProductUnitConversionItemDto {
  @ApiProperty({ example: 'RLL' })
  @IsString()
  @IsNotEmpty()
  uomCode!: string;

  @ApiProperty({ example: 100, description: 'Factor exacto hacia unidad base (ej. 1 rollo = 100 m)' })
  @IsNumber()
  @Min(0.000001)
  factorToBase!: number;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isPurchaseUnit?: boolean;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @IsBoolean()
  isSaleUnit?: boolean;

  @ApiPropertyOptional({ example: 280000 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  overridePrice?: number;

  @ApiPropertyOptional({ example: '7701234567899' })
  @IsOptional()
  @IsString()
  barcode?: string;
}

export class CreateProductDto {
  @ApiProperty({ example: 'CAB-THHN-12-NEG' })
  @IsString()
  @IsNotEmpty()
  sku!: string;

  @ApiPropertyOptional({ example: 'CEN-12AWG-BK' })
  @IsOptional()
  @IsString()
  manufacturerRef?: string;

  @ApiProperty({ example: 'Cable THHN Calibre 12 AWG Negro (Metro)' })
  @IsString()
  @IsNotEmpty()
  name!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty()
  @IsUUID()
  categoryId!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  brandId?: string;

  @ApiProperty({ example: 'M' })
  @IsString()
  @IsNotEmpty()
  baseUomCode!: string;

  @ApiProperty({ example: 'IVA_19' })
  @IsString()
  @IsNotEmpty()
  taxRuleCode!: string;

  @ApiPropertyOptional({ example: { calibre: '12 AWG', voltaje: '600V' } })
  @IsOptional()
  @IsObject()
  specs?: Record<string, unknown>;

  @ApiPropertyOptional({ example: 0.045 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  weightKg?: number;

  @ApiPropertyOptional({ example: 0.0001 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  volumeM3?: number;

  @ApiProperty({ example: 3200 })
  @IsNumber()
  @Min(0)
  baseSalePrice!: number;

  @ApiPropertyOptional({ example: 18 })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(95)
  minMarginPercent?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isKit?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  requiresSerial?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isCuttable?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  isWeighable?: boolean;

  @ApiPropertyOptional({ type: [ProductBarcodeItemDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProductBarcodeItemDto)
  barcodes?: ProductBarcodeItemDto[];

  @ApiPropertyOptional({ type: [ProductUnitConversionItemDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ProductUnitConversionItemDto)
  unitConversions?: ProductUnitConversionItemDto[];
}

export class LinkProductRelationDto {
  @ApiProperty()
  @IsUUID()
  targetProductId!: string;

  @ApiProperty({ enum: ['SUBSTITUTE', 'COMPLEMENTARY'] })
  @IsIn(['SUBSTITUTE', 'COMPLEMENTARY'])
  relationType!: 'SUBSTITUTE' | 'COMPLEMENTARY';
}

export class AssignProductLocationDto {
  @ApiProperty()
  @IsUUID()
  locationId!: string;

  @ApiProperty({ default: true })
  @IsBoolean()
  isPrimary!: boolean;
}

export class ConvertUomDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsUUID()
  warehouseId?: string;

  @ApiProperty({ example: 'RLL' })
  @IsString()
  @IsNotEmpty()
  uomCode!: string;

  @ApiProperty({ example: 2 })
  @IsNumber()
  @Min(0.0001)
  quantity!: number;
}

export class RegisterCuttingShrinkageDto {
  @ApiProperty()
  @IsUUID()
  productId!: string;

  @ApiProperty()
  @IsUUID()
  warehouseId!: string;

  @ApiProperty({ example: 0.45 })
  @IsNumber()
  @Min(0.0001)
  shrinkageQtyInBase!: number;

  @ApiProperty({ example: 'Retazo no vendible al finalizar rollo de 100m' })
  @IsString()
  @MinLength(5)
  notes!: string;
}

class KitComponentItemDto {
  @ApiProperty()
  @IsUUID()
  componentId!: string;

  @ApiProperty({ example: 1 })
  @IsNumber()
  @Min(0.0001)
  quantityInBase!: number;

  @ApiProperty({ example: 0.65, description: 'Proporción del precio de venta para prorrateo (suma = 1.0)' })
  @IsNumber()
  @Min(0.0001)
  @Max(1)
  priceWeightRatio!: number;
}

export class ConfigureKitDto {
  @ApiProperty({ type: [KitComponentItemDto] })
  @IsArray()
  @ArrayMinSize(2)
  @ValidateNested({ each: true })
  @Type(() => KitComponentItemDto)
  components!: KitComponentItemDto[];
}