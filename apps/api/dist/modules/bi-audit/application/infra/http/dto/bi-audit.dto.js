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
exports.CloseAccountingPeriodDto = exports.ResolveFraudAlertDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_validator_1 = require("class-validator");
class ResolveFraudAlertDto {
    resolutionNotes;
}
exports.ResolveFraudAlertDto = ResolveFraudAlertDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Verificado con cámaras de seguridad y acta de descargos firmada' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MinLength)(5),
    __metadata("design:type", String)
], ResolveFraudAlertDto.prototype, "resolutionNotes", void 0);
class CloseAccountingPeriodDto {
    year;
    month;
}
exports.CloseAccountingPeriodDto = CloseAccountingPeriodDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 2026 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(2020),
    (0, class_validator_1.Max)(2100),
    __metadata("design:type", Number)
], CloseAccountingPeriodDto.prototype, "year", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 11 }),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(12),
    __metadata("design:type", Number)
], CloseAccountingPeriodDto.prototype, "month", void 0);
//# sourceMappingURL=bi-audit.dto.js.map