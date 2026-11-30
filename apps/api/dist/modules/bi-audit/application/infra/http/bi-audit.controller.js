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
exports.BiAuditController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const http_result_1 = require("../../../../../shared/infra/http-result");
const security_decorators_1 = require("../../../../security/infra/http/decorators/security.decorators");
const bi_analytics_use_case_1 = require("../../bi-analytics.use-case");
const period_closing_use_case_1 = require("../../period-closing.use-case");
const bi_audit_dto_1 = require("./dto/bi-audit.dto");
let BiAuditController = class BiAuditController {
    biAnalytics;
    periodClosing;
    constructor(biAnalytics, periodClosing) {
        this.biAnalytics = biAnalytics;
        this.periodClosing = periodClosing;
    }
    getDashboard(branchId, from, to) {
        return this.biAnalytics.getExecutiveDashboard({ branchId, from, to });
    }
    getProfitabilityAbc(branchId, from, to) {
        return this.biAnalytics.getProfitabilityAndAbcReport({ branchId, from, to });
    }
    getFraudRedFlags(onlyUnresolvedRaw) {
        return this.biAnalytics.getFraudRedFlagsReport(onlyUnresolvedRaw !== 'false');
    }
    async resolveAlert(actor, alertId, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.biAnalytics.resolveFraudAlert(actor, alertId, dto.resolutionNotes, req.ip));
    }
    listPeriods() {
        return this.periodClosing.listPeriods();
    }
    getFiscalPackage(year, month) {
        return this.periodClosing.buildFiscalAuxiliaryPackage(Number(year), Number(month));
    }
    async closePeriod(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.periodClosing.closeAccountingPeriod(actor, dto, req.ip));
    }
};
exports.BiAuditController = BiAuditController;
__decorate([
    (0, common_1.Get)('dashboard'),
    (0, security_decorators_1.RequirePermission)('bi.audit', 'L'),
    (0, swagger_1.ApiOperation)({ summary: 'Dashboard Gerencial en tiempo real con KPIs consolidados (RF-28)' }),
    __param(0, (0, common_1.Query)('branchId')),
    __param(1, (0, common_1.Query)('from')),
    __param(2, (0, common_1.Query)('to')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String]),
    __metadata("design:returntype", void 0)
], BiAuditController.prototype, "getDashboard", null);
__decorate([
    (0, common_1.Get)('profitability-abc'),
    (0, security_decorators_1.RequirePermission)('bi.audit', 'L'),
    (0, swagger_1.ApiOperation)({
        summary: 'Análisis de rentabilidad, rotación, Pareto ABC e inventario "hueso" (RF-29)',
    }),
    __param(0, (0, common_1.Query)('branchId')),
    __param(1, (0, common_1.Query)('from')),
    __param(2, (0, common_1.Query)('to')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String]),
    __metadata("design:returntype", Promise)
], BiAuditController.prototype, "getProfitabilityAbc", null);
__decorate([
    (0, common_1.Get)('fraud-red-flags'),
    (0, security_decorators_1.RequirePermission)('bi.audit', 'L'),
    (0, swagger_1.ApiOperation)({
        summary: 'Consola de banderas rojas antifraude y métricas conductuales (RF-30 / CB-07)',
    }),
    __param(0, (0, common_1.Query)('onlyUnresolved')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], BiAuditController.prototype, "getFraudRedFlags", null);
__decorate([
    (0, common_1.Post)('fraud-alerts/:alertId/resolve'),
    (0, security_decorators_1.RequirePermission)('bi.audit', 'A'),
    (0, swagger_1.ApiOperation)({ summary: 'Marcar alerta antifraude como investigada y resuelta (RF-30)' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('alertId', common_1.ParseUUIDPipe)),
    __param(2, (0, common_1.Body)()),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, bi_audit_dto_1.ResolveFraudAlertDto, Object]),
    __metadata("design:returntype", Promise)
], BiAuditController.prototype, "resolveAlert", null);
__decorate([
    (0, common_1.Get)('periods'),
    (0, security_decorators_1.RequirePermission)('bi.audit', 'L'),
    (0, swagger_1.ApiOperation)({ summary: 'Listar historial de periodos contables cerrados y abiertos (RF-31)' }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], BiAuditController.prototype, "listPeriods", null);
__decorate([
    (0, common_1.Get)('periods/:year/:month/fiscal-package'),
    (0, security_decorators_1.RequirePermission)('bi.audit', 'L'),
    (0, swagger_1.ApiOperation)({
        summary: 'Previsualizar/exportar libros auxiliares fiscales y CSV contable del mes (RF-31)',
    }),
    __param(0, (0, common_1.Param)('year')),
    __param(1, (0, common_1.Param)('month')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", void 0)
], BiAuditController.prototype, "getFiscalPackage", null);
__decorate([
    (0, common_1.Post)('periods/close'),
    (0, security_decorators_1.RequirePermission)('bi.audit', 'A'),
    (0, swagger_1.ApiOperation)({
        summary: 'Ejecutar cierre definitivo mensual/fiscal validando cajas, DIAN y traslados (RF-31)',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, bi_audit_dto_1.CloseAccountingPeriodDto, Object]),
    __metadata("design:returntype", Promise)
], BiAuditController.prototype, "closePeriod", null);
exports.BiAuditController = BiAuditController = __decorate([
    (0, swagger_1.ApiTags)('Módulo 7 — BI Gerencial, Rentabilidad ABC, Antifraude y Cierre Contable'),
    (0, swagger_1.ApiBearerAuth)(),
    (0, common_1.Controller)('bi-audit'),
    __metadata("design:paramtypes", [bi_analytics_use_case_1.BiAnalyticsUseCase,
        period_closing_use_case_1.PeriodClosingUseCase])
], BiAuditController);
//# sourceMappingURL=bi-audit.controller.js.map