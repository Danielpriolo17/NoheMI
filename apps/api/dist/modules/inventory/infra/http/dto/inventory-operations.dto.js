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
exports.ApproveCycleCountDto = exports.SubmitBlindCountDto = exports.OpenCycleCountDto = exports.ConfirmTransferReceiptDto = exports.DispatchTransferDto = exports.SetStockThresholdsDto = exports.RegisterBlindReceiptDto = exports.CreatePurchaseOrderDto = exports.CreateSupplierDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const ADJUSTMENT_REASONS = [
    'MERMA',
    'ROTURA',
    'ROBO',
    'ERROR_DIGITACION',
];
class CreateSupplierDto {
    taxId;
    businessName;
    contactName;
    email;
    phone;
    paymentTermDays;
    leadTimeDays;
    earlyPayDiscount;
}
exports.CreateSupplierDto = CreateSupplierDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: '900123456-1' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateSupplierDto.prototype, "taxId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Distribuidora Nacional de Cementos S.A.S.' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateSupplierDto.prototype, "businessName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 'Laura Gómez' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateSupplierDto.prototype, "contactName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 'pedidos@cementos.co' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEmail)(),
    __metadata("design:type", String)
], CreateSupplierDto.prototype, "email", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: '3001234567' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateSupplierDto.prototype, "phone", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 30 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], CreateSupplierDto.prototype, "paymentTermDays", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 5 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], CreateSupplierDto.prototype, "leadTimeDays", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 2.5 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(50),
    __metadata("design:type", Number)
], CreateSupplierDto.prototype, "earlyPayDiscount", void 0);
class PurchaseOrderItemDto {
    productId;
    uomCode;
    orderedQty;
    unitPrice;
}
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], PurchaseOrderItemDto.prototype, "productId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'RLL' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], PurchaseOrderItemDto.prototype, "uomCode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 10 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.0001),
    __metadata("design:type", Number)
], PurchaseOrderItemDto.prototype, "orderedQty", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 220000 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], PurchaseOrderItemDto.prototype, "unitPrice", void 0);
class CreatePurchaseOrderDto {
    supplierId;
    warehouseId;
    expectedAt;
    items;
}
exports.CreatePurchaseOrderDto = CreatePurchaseOrderDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CreatePurchaseOrderDto.prototype, "supplierId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CreatePurchaseOrderDto.prototype, "warehouseId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: '2026-12-05T12:00:00.000Z' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], CreatePurchaseOrderDto.prototype, "expectedAt", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [PurchaseOrderItemDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => PurchaseOrderItemDto),
    __metadata("design:type", Array)
], CreatePurchaseOrderDto.prototype, "items", void 0);
class BlindReceiptItemDto {
    productId;
    countedQtyInBase;
    damagedQtyInBase;
    serialNumbers;
}
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], BlindReceiptItemDto.prototype, "productId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 1000, description: 'Cantidad física contada en unidad base (ej. 10 rollos = 1000 m)' }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], BlindReceiptItemDto.prototype, "countedQtyInBase", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 0 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], BlindReceiptItemDto.prototype, "damagedQtyInBase", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [String], example: ['SN-TAL-0001'] }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsString)({ each: true }),
    __metadata("design:type", Array)
], BlindReceiptItemDto.prototype, "serialNumbers", void 0);
class RegisterBlindReceiptDto {
    purchaseOrderId;
    supplierInvoiceNum;
    freightCost;
    insuranceCost;
    items;
}
exports.RegisterBlindReceiptDto = RegisterBlindReceiptDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], RegisterBlindReceiptDto.prototype, "purchaseOrderId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'FAC-PROV-8891' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], RegisterBlindReceiptDto.prototype, "supplierInvoiceNum", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 150000 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], RegisterBlindReceiptDto.prototype, "freightCost", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 20000 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], RegisterBlindReceiptDto.prototype, "insuranceCost", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [BlindReceiptItemDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => BlindReceiptItemDto),
    __metadata("design:type", Array)
], RegisterBlindReceiptDto.prototype, "items", void 0);
class SetStockThresholdsDto {
    productId;
    warehouseId;
    minStock;
    maxStock;
}
exports.SetStockThresholdsDto = SetStockThresholdsDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], SetStockThresholdsDto.prototype, "productId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], SetStockThresholdsDto.prototype, "warehouseId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 100 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], SetStockThresholdsDto.prototype, "minStock", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 1000 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], SetStockThresholdsDto.prototype, "maxStock", void 0);
class TransferItemDto {
    productId;
    quantityInBase;
}
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], TransferItemDto.prototype, "productId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 50 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.0001),
    __metadata("design:type", Number)
], TransferItemDto.prototype, "quantityInBase", void 0);
class DispatchTransferDto {
    originWarehouseId;
    destWarehouseId;
    driverName;
    vehiclePlate;
    items;
}
exports.DispatchTransferDto = DispatchTransferDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], DispatchTransferDto.prototype, "originWarehouseId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], DispatchTransferDto.prototype, "destWarehouseId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 'Jorge Martínez' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], DispatchTransferDto.prototype, "driverName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 'KLM-456' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], DispatchTransferDto.prototype, "vehiclePlate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [TransferItemDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => TransferItemDto),
    __metadata("design:type", Array)
], DispatchTransferDto.prototype, "items", void 0);
class ConfirmTransferItemDto {
    productId;
    receivedQtyInBase;
}
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], ConfirmTransferItemDto.prototype, "productId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 50 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], ConfirmTransferItemDto.prototype, "receivedQtyInBase", void 0);
class ConfirmTransferReceiptDto {
    items;
}
exports.ConfirmTransferReceiptDto = ConfirmTransferReceiptDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: [ConfirmTransferItemDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => ConfirmTransferItemDto),
    __metadata("design:type", Array)
], ConfirmTransferReceiptDto.prototype, "items", void 0);
class OpenCycleCountDto {
    warehouseId;
    scope;
    productIds;
}
exports.OpenCycleCountDto = OpenCycleCountDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], OpenCycleCountDto.prototype, "warehouseId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'ABC_A_PASILLO_01' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], OpenCycleCountDto.prototype, "scope", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [String] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.IsUUID)('4', { each: true }),
    __metadata("design:type", Array)
], OpenCycleCountDto.prototype, "productIds", void 0);
class BlindCountEntryDto {
    productId;
    countedQty;
    adjustmentReason;
}
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], BlindCountEntryDto.prototype, "productId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 98.5 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], BlindCountEntryDto.prototype, "countedQty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: ADJUSTMENT_REASONS }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(ADJUSTMENT_REASONS),
    __metadata("design:type", String)
], BlindCountEntryDto.prototype, "adjustmentReason", void 0);
class SubmitBlindCountDto {
    passNumber;
    toleranceUnits;
    counts;
}
exports.SubmitBlindCountDto = SubmitBlindCountDto;
__decorate([
    (0, swagger_1.ApiProperty)({ enum: [1, 2], example: 1 }),
    (0, class_validator_1.IsIn)([1, 2]),
    __metadata("design:type", Number)
], SubmitBlindCountDto.prototype, "passNumber", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 0 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], SubmitBlindCountDto.prototype, "toleranceUnits", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [BlindCountEntryDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => BlindCountEntryDto),
    __metadata("design:type", Array)
], SubmitBlindCountDto.prototype, "counts", void 0);
class ApproveCycleCountDto {
    defaultReason;
}
exports.ApproveCycleCountDto = ApproveCycleCountDto;
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ADJUSTMENT_REASONS, example: 'ERROR_DIGITACION' }),
    (0, class_validator_1.IsIn)(ADJUSTMENT_REASONS),
    __metadata("design:type", String)
], ApproveCycleCountDto.prototype, "defaultReason", void 0);
//# sourceMappingURL=inventory-operations.dto.js.map