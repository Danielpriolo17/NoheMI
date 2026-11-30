"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ConfigureKitDto = exports.RegisterCuttingShrinkageDto = exports.ConvertUomDto = exports.AssignProductLocationDto = exports.LinkProductRelationDto = exports.CreateProductDto = exports.CreateBrandDto = exports.CreateCategoryDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
class CreateCategoryDto {
    code;
    name;
    parentId;
    maxShrinkagePercent;
    minMarginPercent;
}
exports.CreateCategoryDto = CreateCategoryDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'CAT-ELEC' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateCategoryDto.prototype, "code", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Cables y Conductores Eléctricos' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateCategoryDto.prototype, "name", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CreateCategoryDto.prototype, "parentId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 2.0, description: 'Tope porcentual mensual de merma técnica por corte (CB-05)' }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(25),
    __metadata("design:type", Number)
], CreateCategoryDto.prototype, "maxShrinkagePercent", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 15.0, description: 'Margen mínimo permitido sobre CPP (RF-12)' }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(95),
    __metadata("design:type", Number)
], CreateCategoryDto.prototype, "minMarginPercent", void 0);
class CreateBrandDto {
    name;
}
exports.CreateBrandDto = CreateBrandDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'CENTELSA' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateBrandDto.prototype, "name", void 0);
class ProductBarcodeItemDto {
    barcode;
    isPrimary;
}
__decorate([
    (0, swagger_1.ApiProperty)({ example: '7701234567890' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], ProductBarcodeItemDto.prototype, "barcode", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ProductBarcodeItemDto.prototype, "isPrimary", void 0);
class ProductUnitConversionItemDto {
    uomCode;
    factorToBase;
    isPurchaseUnit;
    isSaleUnit;
    overridePrice;
    barcode;
}
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'RLL' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], ProductUnitConversionItemDto.prototype, "uomCode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 100, description: 'Factor exacto hacia unidad base (ej. 1 rollo = 100 m)' }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.000001),
    __metadata("design:type", Number)
], ProductUnitConversionItemDto.prototype, "factorToBase", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ProductUnitConversionItemDto.prototype, "isPurchaseUnit", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ProductUnitConversionItemDto.prototype, "isSaleUnit", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 280000 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], ProductUnitConversionItemDto.prototype, "overridePrice", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: '7701234567899' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ProductUnitConversionItemDto.prototype, "barcode", void 0);
class CreateProductDto {
    sku;
    manufacturerRef;
    name;
    description;
    categoryId;
    brandId;
    baseUomCode;
    taxRuleCode;
    specs;
    weightKg;
    volumeM3;
    baseSalePrice;
    minMarginPercent;
    isKit;
    requiresSerial;
    isCuttable;
    isWeighable;
    barcodes;
    unitConversions;
}
exports.CreateProductDto = CreateProductDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'CAB-THHN-12-NEG' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateProductDto.prototype, "sku", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 'CEN-12AWG-BK' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateProductDto.prototype, "manufacturerRef", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Cable THHN Calibre 12 AWG Negro (Metro)' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateProductDto.prototype, "name", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateProductDto.prototype, "description", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CreateProductDto.prototype, "categoryId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CreateProductDto.prototype, "brandId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'M' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateProductDto.prototype, "baseUomCode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'IVA_19' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateProductDto.prototype, "taxRuleCode", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: { calibre: '12 AWG', voltaje: '600V' } }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsObject)(),
    __metadata("design:type", Object)
], CreateProductDto.prototype, "specs", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 0.045 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], CreateProductDto.prototype, "weightKg", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 0.0001 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], CreateProductDto.prototype, "volumeM3", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 3200 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], CreateProductDto.prototype, "baseSalePrice", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 18 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(95),
    __metadata("design:type", Number)
], CreateProductDto.prototype, "minMarginPercent", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CreateProductDto.prototype, "isKit", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CreateProductDto.prototype, "requiresSerial", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CreateProductDto.prototype, "isCuttable", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CreateProductDto.prototype, "isWeighable", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [ProductBarcodeItemDto] }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => ProductBarcodeItemDto),
    __metadata("design:type", Array)
], CreateProductDto.prototype, "barcodes", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [ProductUnitConversionItemDto] }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => ProductUnitConversionItemDto),
    __metadata("design:type", Array)
], CreateProductDto.prototype, "unitConversions", void 0);
class LinkProductRelationDto {
    targetProductId;
    relationType;
}
exports.LinkProductRelationDto = LinkProductRelationDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], LinkProductRelationDto.prototype, "targetProductId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['SUBSTITUTE', 'COMPLEMENTARY'] }),
    (0, class_validator_1.IsIn)(['SUBSTITUTE', 'COMPLEMENTARY']),
    __metadata("design:type", String)
], LinkProductRelationDto.prototype, "relationType", void 0);
class AssignProductLocationDto {
    locationId;
    isPrimary;
}
exports.AssignProductLocationDto = AssignProductLocationDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], AssignProductLocationDto.prototype, "locationId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ default: true }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], AssignProductLocationDto.prototype, "isPrimary", void 0);
class ConvertUomDto {
    warehouseId;
    uomCode;
    quantity;
}
exports.ConvertUomDto = ConvertUomDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], ConvertUomDto.prototype, "warehouseId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'RLL' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], ConvertUomDto.prototype, "uomCode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 2 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.0001),
    __metadata("design:type", Number)
], ConvertUomDto.prototype, "quantity", void 0);
class RegisterCuttingShrinkageDto {
    productId;
    warehouseId;
    shrinkageQtyInBase;
    notes;
}
exports.RegisterCuttingShrinkageDto = RegisterCuttingShrinkageDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], RegisterCuttingShrinkageDto.prototype, "productId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], RegisterCuttingShrinkageDto.prototype, "warehouseId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 0.45 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.0001),
    __metadata("design:type", Number)
], RegisterCuttingShrinkageDto.prototype, "shrinkageQtyInBase", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Retazo no vendible al finalizar rollo de 100m' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(5),
    __metadata("design:type", String)
], RegisterCuttingShrinkageDto.prototype, "notes", void 0);
class KitComponentItemDto {
    componentId;
    quantityInBase;
    priceWeightRatio;
}
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], KitComponentItemDto.prototype, "componentId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 1 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.0001),
    __metadata("design:type", Number)
], KitComponentItemDto.prototype, "quantityInBase", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 0.65, description: 'Proporción del precio de venta para prorrateo (suma = 1.0)' }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.0001),
    (0, class_validator_1.Max)(1),
    __metadata("design:type", Number)
], KitComponentItemDto.prototype, "priceWeightRatio", void 0);
class ConfigureKitDto {
    components;
}
exports.ConfigureKitDto = ConfigureKitDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: [KitComponentItemDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(2),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => KitComponentItemDto),
    __metadata("design:type", Array)
], ConfigureKitDto.prototype, "components", void 0);
//# sourceMappingURL=inventory-catalog.dto.js.map