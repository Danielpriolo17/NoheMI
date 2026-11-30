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
exports.OfflineSyncBatchDto = exports.CreateCreditNoteDto = exports.VoidInvoiceDto = exports.ReportPhantomStockDto = exports.ScanGatePassDto = exports.UpdateDispatchStatusDto = exports.AssignRouteManifestDto = exports.IssueCustodyVoucherDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const client_1 = require("@prisma/client");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const sales_pos_dto_1 = require("./sales-pos.dto");
const REFUND_DESTINATIONS = [
    'CARTERA',
    'SALDO_A_FAVOR',
    'EFECTIVO',
    'TRANSFERENCIA',
];
class CustodyItemDto {
    invoiceItemId;
    qtyInBase;
}
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CustodyItemDto.prototype, "invoiceItemId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 50 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.0001),
    __metadata("design:type", Number)
], CustodyItemDto.prototype, "qtyInBase", void 0);
class IssueCustodyVoucherDto {
    pickedUpByName;
    pickedUpByDoc;
    signatureUrl;
    items;
}
exports.IssueCustodyVoucherDto = IssueCustodyVoucherDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Maestro Luis Herrera' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], IssueCustodyVoucherDto.prototype, "pickedUpByName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '1067890123' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], IssueCustodyVoucherDto.prototype, "pickedUpByDoc", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], IssueCustodyVoucherDto.prototype, "signatureUrl", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [CustodyItemDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => CustodyItemDto),
    __metadata("design:type", Array)
], IssueCustodyVoucherDto.prototype, "items", void 0);
class AssignRouteManifestDto {
    dispatchOrderIds;
    vehiclePlate;
    driverName;
    maxTruckCapacityTons;
    maxTruckVolumeM3;
}
exports.AssignRouteManifestDto = AssignRouteManifestDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: [String] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.IsUUID)('4', { each: true }),
    __metadata("design:type", Array)
], AssignRouteManifestDto.prototype, "dispatchOrderIds", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'TRK-890' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], AssignRouteManifestDto.prototype, "vehiclePlate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Pedro Morales' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], AssignRouteManifestDto.prototype, "driverName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 10, description: 'Capacidad máxima del camión en toneladas' }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.1),
    __metadata("design:type", Number)
], AssignRouteManifestDto.prototype, "maxTruckCapacityTons", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 25, description: 'Capacidad máxima del camión en m³' }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.1),
    __metadata("design:type", Number)
], AssignRouteManifestDto.prototype, "maxTruckVolumeM3", void 0);
class UpdateDispatchStatusDto {
    nextStatus;
    proofPhotoUrl;
}
exports.UpdateDispatchStatusDto = UpdateDispatchStatusDto;
__decorate([
    (0, swagger_1.ApiProperty)({ enum: client_1.DispatchStatus }),
    (0, class_validator_1.IsEnum)(client_1.DispatchStatus),
    __metadata("design:type", String)
], UpdateDispatchStatusDto.prototype, "nextStatus", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 'https://storage.nohemi.local/pod/dsp-001.jpg' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], UpdateDispatchStatusDto.prototype, "proofPhotoUrl", void 0);
class ScanGatePassDto {
    gatePassToken;
}
exports.ScanGatePassDto = ScanGatePassDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'GATE-FE-1-A1B2C3D4' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], ScanGatePassDto.prototype, "gatePassToken", void 0);
class ReportPhantomStockDto {
    dispatchOrderId;
    productId;
    warehouseId;
    notes;
}
exports.ReportPhantomStockDto = ReportPhantomStockDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], ReportPhantomStockDto.prototype, "dispatchOrderId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], ReportPhantomStockDto.prototype, "productId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], ReportPhantomStockDto.prototype, "warehouseId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Sistema mostraba 5 unidades, estante vacío al alistar pedido' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(5),
    __metadata("design:type", String)
], ReportPhantomStockDto.prototype, "notes", void 0);
class VoidInvoiceDto {
    reason;
    supervisorOverrideToken;
}
exports.VoidInvoiceDto = VoidInvoiceDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Error en selección de cliente antes de transmitir a DIAN' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(5),
    __metadata("design:type", String)
], VoidInvoiceDto.prototype, "reason", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Token emitido por /auth/supervisor-override con actionCode VOID_PRE_TRANSMISSION_INVOICE' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], VoidInvoiceDto.prototype, "supervisorOverrideToken", void 0);
class CreditNoteLineDto {
    invoiceItemId;
    returnQtyInBase;
    returnToDamaged;
}
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CreditNoteLineDto.prototype, "invoiceItemId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 10 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.0001),
    __metadata("design:type", Number)
], CreditNoteLineDto.prototype, "returnQtyInBase", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CreditNoteLineDto.prototype, "returnToDamaged", void 0);
class CreateCreditNoteDto {
    invoiceId;
    reason;
    isCustodyCancelOnly;
    refundDestination;
    warehouseVerifiedByUserId;
    refundOverrideToken;
    creditNoteResolutionId;
    items;
}
exports.CreateCreditNoteDto = CreateCreditNoteDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CreateCreditNoteDto.prototype, "invoiceId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Cliente desiste de retirar saldo pendiente en custodia' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(5),
    __metadata("design:type", String)
], CreateCreditNoteDto.prototype, "reason", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ default: false }),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CreateCreditNoteDto.prototype, "isCustodyCancelOnly", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: REFUND_DESTINATIONS }),
    (0, class_validator_1.IsIn)(REFUND_DESTINATIONS),
    __metadata("design:type", String)
], CreateCreditNoteDto.prototype, "refundDestination", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CreateCreditNoteDto.prototype, "warehouseVerifiedByUserId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateCreditNoteDto.prototype, "refundOverrideToken", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CreateCreditNoteDto.prototype, "creditNoteResolutionId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [CreditNoteLineDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => CreditNoteLineDto),
    __metadata("design:type", Array)
], CreateCreditNoteDto.prototype, "items", void 0);
class OfflineSyncBatchDto {
    invoices;
}
exports.OfflineSyncBatchDto = OfflineSyncBatchDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: [sales_pos_dto_1.CreatePosInvoiceDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => sales_pos_dto_1.CreatePosInvoiceDto),
    __metadata("design:type", Array)
], OfflineSyncBatchDto.prototype, "invoices", void 0);
//# sourceMappingURL=sales-operations.dto.js.map