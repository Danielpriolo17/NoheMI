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
exports.CreateCustomerReceiptDto = exports.BlindCloseShiftDto = exports.RegisterCashDropDto = exports.OpenCashShiftDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const client_1 = require("@prisma/client");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
class OpenCashShiftDto {
    terminalId;
    openingFloat;
}
exports.OpenCashShiftDto = OpenCashShiftDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], OpenCashShiftDto.prototype, "terminalId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 300000 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], OpenCashShiftDto.prototype, "openingFloat", void 0);
class RegisterCashDropDto {
    amount;
    destination;
    receiverUsername;
    receiverPin;
}
exports.RegisterCashDropDto = RegisterCashDropDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 2000000 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], RegisterCashDropDto.prototype, "amount", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['BOVEDA', 'CONSIGNACION', 'CAJA_MENOR'], example: 'BOVEDA' }),
    (0, class_validator_1.IsIn)(['BOVEDA', 'CONSIGNACION', 'CAJA_MENOR']),
    __metadata("design:type", String)
], RegisterCashDropDto.prototype, "destination", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'admin' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], RegisterCashDropDto.prototype, "receiverUsername", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '987654' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(4),
    __metadata("design:type", String)
], RegisterCashDropDto.prototype, "receiverPin", void 0);
class DenominationItemDto {
    denomination;
    quantity;
}
__decorate([
    (0, swagger_1.ApiProperty)({ example: 50000 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(50),
    __metadata("design:type", Number)
], DenominationItemDto.prototype, "denomination", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 12 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], DenominationItemDto.prototype, "quantity", void 0);
class BlindCloseShiftDto {
    denominations;
    declaredCards;
    declaredTransfers;
    declaredChecks;
    toleranceAmount;
}
exports.BlindCloseShiftDto = BlindCloseShiftDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: [DenominationItemDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => DenominationItemDto),
    __metadata("design:type", Array)
], BlindCloseShiftDto.prototype, "denominations", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 450000 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], BlindCloseShiftDto.prototype, "declaredCards", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 800000 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], BlindCloseShiftDto.prototype, "declaredTransfers", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 0 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], BlindCloseShiftDto.prototype, "declaredChecks", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 5000 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], BlindCloseShiftDto.prototype, "toleranceAmount", void 0);
class ReceiptAllocationItemDto {
    accountReceivableId;
    amount;
}
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], ReceiptAllocationItemDto.prototype, "accountReceivableId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 500000 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.01),
    __metadata("design:type", Number)
], ReceiptAllocationItemDto.prototype, "amount", void 0);
class CreateCustomerReceiptDto {
    customerId;
    cashShiftId;
    paymentMethod;
    amount;
    retentionAmount;
    isAdvance;
    referenceNumber;
    allocations;
}
exports.CreateCustomerReceiptDto = CreateCustomerReceiptDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CreateCustomerReceiptDto.prototype, "customerId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CreateCustomerReceiptDto.prototype, "cashShiftId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: client_1.PaymentMethod, example: client_1.PaymentMethod.TRANSFERENCIA }),
    (0, class_validator_1.IsEnum)(client_1.PaymentMethod),
    __metadata("design:type", String)
], CreateCustomerReceiptDto.prototype, "paymentMethod", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 1500000 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.01),
    __metadata("design:type", Number)
], CreateCustomerReceiptDto.prototype, "amount", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 37500 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], CreateCustomerReceiptDto.prototype, "retentionAmount", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], CreateCustomerReceiptDto.prototype, "isAdvance", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 'TRF-CARTERA-001' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], CreateCustomerReceiptDto.prototype, "referenceNumber", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [ReceiptAllocationItemDto] }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => ReceiptAllocationItemDto),
    __metadata("design:type", Array)
], CreateCustomerReceiptDto.prototype, "allocations", void 0);
//# sourceMappingURL=treasury.dto.js.map