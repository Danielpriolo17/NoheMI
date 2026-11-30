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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PayrollController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const http_result_1 = require("../../../../shared/infra/http-result");
const security_decorators_1 = require("../../../security/infra/http/decorators/security.decorators");
const payroll_use_case_1 = require("../../application/payroll.use-case");
const payroll_dto_1 = require("./dto/payroll.dto");
let PayrollController = class PayrollController {
    payroll;
    constructor(payroll) {
        this.payroll = payroll;
    }
    async createEmployee(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.payroll.createEmployee(actor, dto, req.ip));
    }
    listEmployees(actor, branchId) {
        return this.payroll.listEmployees(actor, branchId);
    }
    async recordAttendance(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.payroll.recordAttendance(actor, dto, req.ip));
    }
    async createLoan(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.payroll.createEmployeeLoan(actor, dto, req.ip));
    }
    async getCommissions(employeeId, startDate, endDate) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.payroll.calculateEmployeeCommissions(employeeId, new Date(startDate), new Date(endDate)));
    }
    async generatePrePayroll(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.payroll.generatePrePayroll(actor, dto, req.ip));
    }
    async updateSlip(actor, slipId, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.payroll.updatePrePayrollSlip(actor, slipId, dto, req.ip));
    }
    async closePeriod(actor, payrollPeriodId, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.payroll.closePayrollPeriod(actor, payrollPeriodId, req.ip));
    }
};
exports.PayrollController = PayrollController;
__decorate([
    (0, common_1.Post)('employees'),
    (0, security_decorators_1.RequirePermission)('payroll.management', 'C'),
    (0, swagger_1.ApiOperation)({ summary: 'Registrar empleado y reglas de comisión (RF-25, RF-26)' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, payroll_dto_1.CreateEmployeeDto, Object]),
    __metadata("design:returntype", Promise)
], PayrollController.prototype, "createEmployee", null);
__decorate([
    (0, common_1.Get)('employees'),
    (0, security_decorators_1.RequirePermission)('payroll.management', 'L'),
    (0, swagger_1.ApiOperation)({ summary: 'Listar personal (restringido a ficha propia para roles operativos)' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Query)('branchId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], PayrollController.prototype, "listEmployees", null);
__decorate([
    (0, common_1.Post)('attendance'),
    (0, security_decorators_1.RequirePermission)('payroll.management', 'C'),
    (0, swagger_1.ApiOperation)({ summary: 'Registrar marcación de asistencia, horas extras o novedad (RF-25)' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, payroll_dto_1.RecordAttendanceDto, Object]),
    __metadata("design:returntype", Promise)
], PayrollController.prototype, "recordAttendance", null);
__decorate([
    (0, common_1.Post)('loans'),
    (0, security_decorators_1.RequirePermission)('payroll.management', 'C'),
    (0, swagger_1.ApiOperation)({ summary: 'Registrar préstamo o vale interno con plan de cuotas (RF-27)' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, payroll_dto_1.CreateEmployeeLoanDto, Object]),
    __metadata("design:returntype", Promise)
], PayrollController.prototype, "createLoan", null);
__decorate([
    (0, common_1.Get)('employees/:employeeId/commissions'),
    (0, security_decorators_1.RequirePermission)('payroll.management', 'L'),
    (0, swagger_1.ApiOperation)({
        summary: 'Liquidar comisiones por vendedor (sobre facturado o recaudado neto descontando NC) (RF-26)',
    }),
    __param(0, (0, common_1.Param)('employeeId', common_1.ParseUUIDPipe)),
    __param(1, (0, common_1.Query)('startDate')),
    __param(2, (0, common_1.Query)('endDate')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String]),
    __metadata("design:returntype", Promise)
], PayrollController.prototype, "getCommissions", null);
__decorate([
    (0, common_1.Post)('periods/pre-payroll'),
    (0, security_decorators_1.RequirePermission)('payroll.management', 'C'),
    (0, swagger_1.ApiOperation)({
        summary: 'Generar pre-nómina con horas extras, comisiones netas y tope legal de deducciones (RF-27)',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, payroll_dto_1.GeneratePrePayrollDto, Object]),
    __metadata("design:returntype", Promise)
], PayrollController.prototype, "generatePrePayroll", null);
__decorate([
    (0, common_1.Put)('slips/:slipId'),
    (0, security_decorators_1.RequirePermission)('payroll.management', 'E'),
    (0, swagger_1.ApiOperation)({ summary: 'Editar deducciones autorizadas en pre-nómina antes del cierre (RF-27)' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('slipId', common_1.ParseUUIDPipe)),
    __param(2, (0, common_1.Body)()),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, payroll_dto_1.UpdatePrePayrollSlipDto, Object]),
    __metadata("design:returntype", Promise)
], PayrollController.prototype, "updateSlip", null);
__decorate([
    (0, common_1.Post)('periods/:payrollPeriodId/close'),
    (0, security_decorators_1.RequirePermission)('payroll.management', 'A'),
    (0, swagger_1.ApiOperation)({
        summary: 'Cerrar nómina: amortiza préstamos, causa gasto en Egresos y genera plano bancario CSV (RF-27)',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('payrollPeriodId', common_1.ParseUUIDPipe)),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], PayrollController.prototype, "closePeriod", null);
exports.PayrollController = PayrollController = __decorate([
    (0, swagger_1.ApiTags)('Módulo 6 — Nómina, Asistencia y Comisiones'),
    (0, swagger_1.ApiBearerAuth)(),
    (0, common_1.Controller)('payroll'),
    __metadata("design:paramtypes", [payroll_use_case_1.PayrollUseCase])
], PayrollController);
//# sourceMappingURL=payroll.controller.js.map