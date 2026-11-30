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
exports.AccountingController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const http_result_1 = require("../../../../shared/infra/http-result");
const security_decorators_1 = require("../../../security/infra/http/decorators/security.decorators");
const accounting_ar_ap_use_case_1 = require("../../application/accounting-ar-ap.use-case");
const accounting_dto_1 = require("./dto/accounting.dto");
let AccountingController = class AccountingController {
    accounting;
    constructor(accounting) {
        this.accounting = accounting;
    }
    async registerExpense(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.accounting.registerExpense(actor, dto, req.ip));
    }
    listExpenses(branchId, costType, from, to) {
        return this.accounting.listExpenses({ branchId, costType, from, to });
    }
    getArAging(customerId) {
        return this.accounting.getAccountsReceivableAging(customerId);
    }
    syncOverdueBlocks(actor, req) {
        return this.accounting.syncOverdueCustomerBlocks(actor, req.ip);
    }
    listAp(supplierId) {
        return this.accounting.listAccountsPayable(supplierId);
    }
    async payAp(actor, accountPayableId, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.accounting.payAccountPayable(actor, accountPayableId, dto, req.ip));
    }
    getProjectedCashFlow(horizonDaysRaw) {
        return this.accounting.getProjectedCashFlow(horizonDaysRaw ? Number(horizonDaysRaw) : 30);
    }
};
exports.AccountingController = AccountingController;
__decorate([
    (0, common_1.Post)('expenses'),
    (0, security_decorators_1.RequirePermission)('accounting.ar_ap_expenses', 'C'),
    (0, swagger_1.ApiOperation)({
        summary: 'Registrar gasto operativo o de caja menor bloqueando facturas duplicadas (RF-22)',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, accounting_dto_1.RegisterExpenseDto, Object]),
    __metadata("design:returntype", Promise)
], AccountingController.prototype, "registerExpense", null);
__decorate([
    (0, common_1.Get)('expenses'),
    (0, security_decorators_1.RequirePermission)('accounting.ar_ap_expenses', 'L'),
    (0, swagger_1.ApiOperation)({ summary: 'Consultar gastos operativos por sucursal, tipo y rango de fechas' }),
    __param(0, (0, common_1.Query)('branchId')),
    __param(1, (0, common_1.Query)('costType')),
    __param(2, (0, common_1.Query)('from')),
    __param(3, (0, common_1.Query)('to')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String, String]),
    __metadata("design:returntype", void 0)
], AccountingController.prototype, "listExpenses", null);
__decorate([
    (0, common_1.Get)('ar/aging'),
    (0, security_decorators_1.RequirePermission)('accounting.ar_ap_expenses', 'L'),
    (0, swagger_1.ApiOperation)({
        summary: 'Reporte de Cartera CxC clasificada por edades (Corriente, 1-30, 31-60, 61-90, >90 días) (RF-23)',
    }),
    __param(0, (0, common_1.Query)('customerId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], AccountingController.prototype, "getArAging", null);
__decorate([
    (0, common_1.Post)('ar/sync-overdue-blocks'),
    (0, security_decorators_1.RequirePermission)('accounting.ar_ap_expenses', 'A'),
    (0, swagger_1.ApiOperation)({
        summary: 'Sincronizar cartera vencida y activar bloqueo automático en POS por mora (RF-23)',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], AccountingController.prototype, "syncOverdueBlocks", null);
__decorate([
    (0, common_1.Get)('ap'),
    (0, security_decorators_1.RequirePermission)('accounting.ar_ap_expenses', 'L'),
    (0, swagger_1.ApiOperation)({
        summary: 'Calendario de Cuentas por Pagar con alertas de descuento por pronto pago (RF-24)',
    }),
    __param(0, (0, common_1.Query)('supplierId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], AccountingController.prototype, "listAp", null);
__decorate([
    (0, common_1.Post)('ap/:accountPayableId/pay'),
    (0, security_decorators_1.RequirePermission)('accounting.ar_ap_expenses', 'A'),
    (0, swagger_1.ApiOperation)({ summary: 'Registrar pago/egreso a proveedor con descuento por pronto pago (RF-24)' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('accountPayableId', common_1.ParseUUIDPipe)),
    __param(2, (0, common_1.Body)()),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, accounting_dto_1.PayAccountPayableDto, Object]),
    __metadata("design:returntype", Promise)
], AccountingController.prototype, "payAp", null);
__decorate([
    (0, common_1.Get)('cash-flow/projected'),
    (0, security_decorators_1.RequirePermission)('accounting.ar_ap_expenses', 'L'),
    (0, swagger_1.ApiOperation)({
        summary: 'Flujo de caja proyectado semanal cruzando CxC por recaudar vs CxP programadas (RF-24)',
    }),
    __param(0, (0, common_1.Query)('horizonDays')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], AccountingController.prototype, "getProjectedCashFlow", null);
exports.AccountingController = AccountingController = __decorate([
    (0, swagger_1.ApiTags)('Módulo 5 — Gastos, Cartera (CxC), Proveedores (CxP) y Flujo de Caja'),
    (0, swagger_1.ApiBearerAuth)(),
    (0, common_1.Controller)('accounting'),
    __metadata("design:paramtypes", [accounting_ar_ap_use_case_1.AccountingArApUseCase])
], AccountingController);
//# sourceMappingURL=accounting.controller.js.map