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
exports.PayAccountPayableDto = exports.RegisterExpenseDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_validator_1 = require("class-validator");
class RegisterExpenseDto {
    branchId;
    category;
    costType;
    thirdPartyTaxId;
    thirdPartyName;
    supplierInvoiceNum;
    sourceFund;
    amount;
    taxAmount;
    supportFileUrl;
    expenseDate;
}
exports.RegisterExpenseDto = RegisterExpenseDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], RegisterExpenseDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'COMBUSTIBLE_FLOTA' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], RegisterExpenseDto.prototype, "category", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['FIJO', 'VARIABLE'], example: 'VARIABLE' }),
    (0, class_validator_1.IsIn)(['FIJO', 'VARIABLE']),
    __metadata("design:type", String)
], RegisterExpenseDto.prototype, "costType", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '890900608-9' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], RegisterExpenseDto.prototype, "thirdPartyTaxId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Estación de Servicio El Sinú' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], RegisterExpenseDto.prototype, "thirdPartyName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'FE-COMB-4512' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], RegisterExpenseDto.prototype, "supplierInvoiceNum", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['BANCO', 'CAJA_MENOR'], example: 'CAJA_MENOR' }),
    (0, class_validator_1.IsIn)(['BANCO', 'CAJA_MENOR']),
    __metadata("design:type", String)
], RegisterExpenseDto.prototype, "sourceFund", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 180000 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.01),
    __metadata("design:type", Number)
], RegisterExpenseDto.prototype, "amount", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 0 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], RegisterExpenseDto.prototype, "taxAmount", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 'https://storage.nohemi.local/expenses/fe-4512.pdf' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], RegisterExpenseDto.prototype, "supportFileUrl", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-11-30T15:00:00.000Z' }),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], RegisterExpenseDto.prototype, "expenseDate", void 0);
class PayAccountPayableDto {
    paymentAmount;
    applyEarlyPayDiscount;
    paymentReference;
}
exports.PayAccountPayableDto = PayAccountPayableDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 1200000 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.01),
    __metadata("design:type", Number)
], PayAccountPayableDto.prototype, "paymentAmount", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PayAccountPayableDto.prototype, "applyEarlyPayDiscount", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'EGR-BANCO-2026-089' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], PayAccountPayableDto.prototype, "paymentReference", void 0);
//# sourceMappingURL=accounting.dto.js.map