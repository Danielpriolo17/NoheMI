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
exports.LogCartItemRemovalDto = exports.CreatePosInvoiceDto = exports.CreateQuoteOrPresaleDto = exports.CreateCustomerDto = exports.UpsertPriceListItemDto = exports.CreatePriceListDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const client_1 = require("@prisma/client");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
class CreatePriceListDto {
    code;
    name;
    segment;
}
exports.CreatePriceListDto = CreatePriceListDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'LP-CONTRATISTA' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreatePriceListDto.prototype, "code", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Lista Preferencial Contratistas y Maestros de Obra' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreatePriceListDto.prototype, "name", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: client_1.CustomerSegment }),
    (0, class_validator_1.IsEnum)(client_1.CustomerSegment),
    __metadata("design:type", String)
], CreatePriceListDto.prototype, "segment", void 0);
class UpsertPriceListItemDto {
    productId;
    minQuantity;
    unitPrice;
    maxDiscountPct;
}
exports.UpsertPriceListItemDto = UpsertPriceListItemDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], UpsertPriceListItemDto.prototype, "productId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 100, description: 'Cantidad mínima en unidad base para aplicar esta escala' }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.0001),
    __metadata("design:type", Number)
], UpsertPriceListItemDto.prototype, "minQuantity", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 2950 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], UpsertPriceListItemDto.prototype, "unitPrice", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 5 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(50),
    __metadata("design:type", Number)
], UpsertPriceListItemDto.prototype, "maxDiscountPct", void 0);
class AuthorizedPickupDto {
    documentNumber;
    fullName;
}
__decorate([
    (0, swagger_1.ApiProperty)({ example: '1067890123' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], AuthorizedPickupDto.prototype, "documentNumber", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Maestro Luis Herrera' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], AuthorizedPickupDto.prototype, "fullName", void 0);
class DeliveryAddressDto {
    label;
    address;
    zone;
}
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Obra Edificio Alameda' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], DeliveryAddressDto.prototype, "label", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Calle 41 #12-30' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], DeliveryAddressDto.prototype, "address", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 'NORTE' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], DeliveryAddressDto.prototype, "zone", void 0);
class CreateCustomerDto {
    taxId;
    fullName;
    segment;
    priceListId;
    email;
    phone;
    creditLimit;
    creditTermDays;
    gracePeriodDays;
    authorizedPickups;
    deliveryAddresses;
}
exports.CreateCustomerDto = CreateCustomerDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: '901445566-2' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateCustomerDto.prototype, "taxId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Constructora del Sinú S.A.S.' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateCustomerDto.prototype, "fullName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: client_1.CustomerSegment, default: client_1.CustomerSegment.MOSTRADOR }),
    (0, class_validator_1.IsEnum)(client_1.CustomerSegment),
    __metadata("design:type", String)
], CreateCustomerDto.prototype, "segment", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CreateCustomerDto.prototype, "priceListId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 'compras@constructorasinu.co' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEmail)(),
    __metadata("design:type", String)
], CreateCustomerDto.prototype, "email", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: '3105551234' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateCustomerDto.prototype, "phone", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 25000000 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], CreateCustomerDto.prototype, "creditLimit", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 30 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], CreateCustomerDto.prototype, "creditTermDays", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 5 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], CreateCustomerDto.prototype, "gracePeriodDays", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [AuthorizedPickupDto] }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => AuthorizedPickupDto),
    __metadata("design:type", Array)
], CreateCustomerDto.prototype, "authorizedPickups", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [DeliveryAddressDto] }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => DeliveryAddressDto),
    __metadata("design:type", Array)
], CreateCustomerDto.prototype, "deliveryAddresses", void 0);
class QuoteLineDto {
    productId;
    warehouseId;
    uomCode;
    quantity;
    discountPercent;
}
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], QuoteLineDto.prototype, "productId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], QuoteLineDto.prototype, "warehouseId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'M' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], QuoteLineDto.prototype, "uomCode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 25.5 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.0001),
    __metadata("design:type", Number)
], QuoteLineDto.prototype, "quantity", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 0 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(50),
    __metadata("design:type", Number)
], QuoteLineDto.prototype, "discountPercent", void 0);
class CreateQuoteOrPresaleDto {
    customerId;
    projectName;
    validDays;
    mode;
    items;
}
exports.CreateQuoteOrPresaleDto = CreateQuoteOrPresaleDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CreateQuoteOrPresaleDto.prototype, "customerId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 'Torre B - Instalación Eléctrica' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateQuoteOrPresaleDto.prototype, "projectName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 7 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], CreateQuoteOrPresaleDto.prototype, "validDays", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['COTIZACION', 'PREVENTA'], example: 'PREVENTA' }),
    (0, class_validator_1.IsIn)(['COTIZACION', 'PREVENTA']),
    __metadata("design:type", String)
], CreateQuoteOrPresaleDto.prototype, "mode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [QuoteLineDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => QuoteLineDto),
    __metadata("design:type", Array)
], CreateQuoteOrPresaleDto.prototype, "items", void 0);
class PosInvoiceItemDto {
    productId;
    warehouseId;
    uomCode;
    quantity;
    discountPercent;
    serialNumbers;
}
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PosInvoiceItemDto.prototype, "productId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PosInvoiceItemDto.prototype, "warehouseId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'M' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], PosInvoiceItemDto.prototype, "uomCode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 12.5 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.0001),
    __metadata("design:type", Number)
], PosInvoiceItemDto.prototype, "quantity", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 0 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(80),
    __metadata("design:type", Number)
], PosInvoiceItemDto.prototype, "discountPercent", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [String] }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsString)({ each: true }),
    __metadata("design:type", Array)
], PosInvoiceItemDto.prototype, "serialNumbers", void 0);
class PosPaymentDto {
    method;
    amount;
    bankName;
    referenceNumber;
}
__decorate([
    (0, swagger_1.ApiProperty)({ enum: client_1.PaymentMethod, example: client_1.PaymentMethod.EFECTIVO }),
    (0, class_validator_1.IsEnum)(client_1.PaymentMethod),
    __metadata("design:type", String)
], PosPaymentDto.prototype, "method", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 50000 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.01),
    __metadata("design:type", Number)
], PosPaymentDto.prototype, "amount", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 'Bancolombia' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], PosPaymentDto.prototype, "bankName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 'TRF-20261130-9912' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], PosPaymentDto.prototype, "referenceNumber", void 0);
class CreatePosInvoiceDto {
    idempotencyKey;
    terminalId;
    customerId;
    sellerId;
    quoteId;
    deliveryMode;
    isContingency;
    deliveryAddress;
    deliveryZone;
    freightFee;
    discountOverrideToken;
    creditOverrideToken;
    overrideReferenceId;
    items;
    payments;
}
exports.CreatePosInvoiceDto = CreatePosInvoiceDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'pos01-20261130-0001', description: 'Clave única idempotente para reintentos offline (CB-01)' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreatePosInvoiceDto.prototype, "idempotencyKey", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CreatePosInvoiceDto.prototype, "terminalId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CreatePosInvoiceDto.prototype, "customerId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CreatePosInvoiceDto.prototype, "sellerId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CreatePosInvoiceDto.prototype, "quoteId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: client_1.InvoiceDeliveryMode, default: client_1.InvoiceDeliveryMode.RETIRO_INMEDIATO }),
    (0, class_validator_1.IsEnum)(client_1.InvoiceDeliveryMode),
    __metadata("design:type", String)
], CreatePosInvoiceDto.prototype, "deliveryMode", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CreatePosInvoiceDto.prototype, "isContingency", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 'Calle 41 #12-30 Obra Alameda' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreatePosInvoiceDto.prototype, "deliveryAddress", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 'NORTE' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreatePosInvoiceDto.prototype, "deliveryZone", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 0 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], CreatePosInvoiceDto.prototype, "freightFee", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreatePosInvoiceDto.prototype, "discountOverrideToken", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreatePosInvoiceDto.prototype, "creditOverrideToken", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreatePosInvoiceDto.prototype, "overrideReferenceId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [PosInvoiceItemDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => PosInvoiceItemDto),
    __metadata("design:type", Array)
], CreatePosInvoiceDto.prototype, "items", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [PosPaymentDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => PosPaymentDto),
    __metadata("design:type", Array)
], CreatePosInvoiceDto.prototype, "payments", void 0);
class LogCartItemRemovalDto {
    terminalId;
    cashShiftId;
    productId;
    sku;
    quantity;
    unitPrice;
    reason;
}
exports.LogCartItemRemovalDto = LogCartItemRemovalDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], LogCartItemRemovalDto.prototype, "terminalId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], LogCartItemRemovalDto.prototype, "cashShiftId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], LogCartItemRemovalDto.prototype, "productId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'CAB-THHN-12-NEG' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], LogCartItemRemovalDto.prototype, "sku", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 5 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.0001),
    __metadata("design:type", Number)
], LogCartItemRemovalDto.prototype, "quantity", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 3200 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], LogCartItemRemovalDto.prototype, "unitPrice", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 'Cliente desistió del artículo' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], LogCartItemRemovalDto.prototype, "reason", void 0);
//# sourceMappingURL=sales-pos.dto.js.map