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
exports.UpdatePrePayrollSlipDto = exports.GeneratePrePayrollDto = exports.CreateEmployeeLoanDto = exports.RecordAttendanceDto = exports.CreateEmployeeDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const client_1 = require("@prisma/client");
const class_validator_1 = require("class-validator");
class CreateEmployeeDto {
    branchId;
    userId;
    documentNumber;
    fullName;
    position;
    contractType;
    baseSalary;
    commissionBasis;
    commissionRate;
    hiredAt;
}
exports.CreateEmployeeDto = CreateEmployeeDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CreateEmployeeDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CreateEmployeeDto.prototype, "userId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '1067901234' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateEmployeeDto.prototype, "documentNumber", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Andrea López' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateEmployeeDto.prototype, "fullName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Asesor Comercial Mostrador' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateEmployeeDto.prototype, "position", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'INDEFINIDO' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateEmployeeDto.prototype, "contractType", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 1800000 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], CreateEmployeeDto.prototype, "baseSalary", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: client_1.CommissionBasis, default: client_1.CommissionBasis.VENTA_RECAUDADA }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsEnum)(client_1.CommissionBasis),
    __metadata("design:type", String)
], CreateEmployeeDto.prototype, "commissionBasis", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 1.5 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(30),
    __metadata("design:type", Number)
], CreateEmployeeDto.prototype, "commissionRate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-01-15T00:00:00.000Z' }),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], CreateEmployeeDto.prototype, "hiredAt", void 0);
class RecordAttendanceDto {
    employeeId;
    workDate;
    clockIn;
    clockOut;
    overtimeHours;
    noveltyType;
}
exports.RecordAttendanceDto = RecordAttendanceDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], RecordAttendanceDto.prototype, "employeeId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-11-30' }),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], RecordAttendanceDto.prototype, "workDate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-11-30T07:00:00.000Z' }),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], RecordAttendanceDto.prototype, "clockIn", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: '2026-11-30T17:00:00.000Z' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], RecordAttendanceDto.prototype, "clockOut", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 2 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], RecordAttendanceDto.prototype, "overtimeHours", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: ['PERMISO', 'INCAPACIDAD', 'VACACIONES'] }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['PERMISO', 'INCAPACIDAD', 'VACACIONES']),
    __metadata("design:type", String)
], RecordAttendanceDto.prototype, "noveltyType", void 0);
class CreateEmployeeLoanDto {
    employeeId;
    totalAmount;
    installmentValue;
    reason;
}
exports.CreateEmployeeLoanDto = CreateEmployeeLoanDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], CreateEmployeeLoanDto.prototype, "employeeId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 600000 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], CreateEmployeeLoanDto.prototype, "totalAmount", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 150000 }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], CreateEmployeeLoanDto.prototype, "installmentValue", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Calamidad doméstica — 4 cuotas' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], CreateEmployeeLoanDto.prototype, "reason", void 0);
class GeneratePrePayrollDto {
    code;
    startDate;
    endDate;
    prorationFactor;
}
exports.GeneratePrePayrollDto = GeneratePrePayrollDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'NOM-2026-11-Q2' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], GeneratePrePayrollDto.prototype, "code", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-11-16T00:00:00.000Z' }),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], GeneratePrePayrollDto.prototype, "startDate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-11-30T23:59:59.000Z' }),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], GeneratePrePayrollDto.prototype, "endDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 0.5, description: '0.5 quincenal, 1.0 mensual' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0.1),
    (0, class_validator_1.Max)(1),
    __metadata("design:type", Number)
], GeneratePrePayrollDto.prototype, "prorationFactor", void 0);
class UpdatePrePayrollSlipDto {
    otherDeductions;
    overtimeEarned;
}
exports.UpdatePrePayrollSlipDto = UpdatePrePayrollSlipDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 25000, description: 'Descuentos autorizados (ej. faltante de caja comprobado)' }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], UpdatePrePayrollSlipDto.prototype, "otherDeductions", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 45000 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], UpdatePrePayrollSlipDto.prototype, "overtimeEarned", void 0);
//# sourceMappingURL=payroll.dto.js.map