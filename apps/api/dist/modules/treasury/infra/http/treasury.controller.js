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
exports.TreasuryController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const client_1 = require("@prisma/client");
const http_result_1 = require("../../../../shared/infra/http-result");
const security_decorators_1 = require("../../../security/infra/http/decorators/security.decorators");
const cash_shift_use_case_1 = require("../../application/cash-shift.use-case");
const customer_receipts_use_case_1 = require("../../application/customer-receipts.use-case");
const treasury_dto_1 = require("./dto/treasury.dto");
let TreasuryController = class TreasuryController {
    cashShift;
    receipts;
    constructor(cashShift, receipts) {
        this.cashShift = cashShift;
        this.receipts = receipts;
    }
    async openShift(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.cashShift.openShift(actor, dto, req.ip));
    }
    listShifts(branchId, terminalId, status) {
        return this.cashShift.listShifts({ branchId, terminalId, status });
    }
    async getSafetyStatus(actor, shiftId) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.cashShift.getShiftSafetyStatus(actor, shiftId));
    }
    async registerCashDrop(actor, shiftId, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.cashShift.registerCashDrop(actor, { ...dto, cashShiftId: shiftId }, req.ip));
    }
    async closeShiftBlind(actor, shiftId, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.cashShift.closeShiftBlind(actor, { ...dto, cashShiftId: shiftId }, req.ip));
    }
    async confirmTransfer(actor, paymentId, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.cashShift.confirmBankTransfer(actor, paymentId, req.ip));
    }
    async registerCustomerReceipt(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.receipts.registerReceipt(actor, dto, req.ip));
    }
};
exports.TreasuryController = TreasuryController;
__decorate([
    (0, common_1.Post)('cash-shifts/open'),
    (0, security_decorators_1.RequirePermission)('treasury.cash_shifts', 'C'),
    (0, swagger_1.ApiOperation)({ summary: 'Abrir turno de caja en terminal POS con base inicial (RF-18)' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, treasury_dto_1.OpenCashShiftDto, Object]),
    __metadata("design:returntype", Promise)
], TreasuryController.prototype, "openShift", null);
__decorate([
    (0, common_1.Get)('cash-shifts'),
    (0, security_decorators_1.RequirePermission)('treasury.cash_shifts', 'L'),
    (0, swagger_1.ApiOperation)({ summary: 'Listar turnos de caja (teóricos ocultos automáticamente para cajeros)' }),
    __param(0, (0, common_1.Query)('branchId')),
    __param(1, (0, common_1.Query)('terminalId')),
    __param(2, (0, common_1.Query)('status')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String]),
    __metadata("design:returntype", void 0)
], TreasuryController.prototype, "listShifts", null);
__decorate([
    (0, common_1.Get)('cash-shifts/:shiftId/safety-status'),
    (0, security_decorators_1.RequirePermission)('treasury.cash_shifts', 'L'),
    (0, swagger_1.ApiOperation)({
        summary: 'Verificar alerta obligatoria de sangría por tope de efectivo sin exponer teórico al cajero (RF-19)',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('shiftId', common_1.ParseUUIDPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], TreasuryController.prototype, "getSafetyStatus", null);
__decorate([
    (0, common_1.Post)('cash-shifts/:shiftId/drops'),
    (0, security_decorators_1.RequirePermission)('treasury.cash_drops', 'C'),
    (0, swagger_1.ApiOperation)({
        summary: 'Registrar sangría de efectivo con doble confirmación digital y PIN del tesorero/admin (RF-19)',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('shiftId', common_1.ParseUUIDPipe)),
    __param(2, (0, common_1.Body)()),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, treasury_dto_1.RegisterCashDropDto, Object]),
    __metadata("design:returntype", Promise)
], TreasuryController.prototype, "registerCashDrop", null);
__decorate([
    (0, common_1.Post)('cash-shifts/:shiftId/close-blind'),
    (0, security_decorators_1.RequirePermission)('treasury.cash_shifts', 'C'),
    (0, swagger_1.ApiOperation)({
        summary: 'Cerrar turno de caja con Arqueo Ciego por denominación e inmutabilidad posterior (RF-20 / CB-07)',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('shiftId', common_1.ParseUUIDPipe)),
    __param(2, (0, common_1.Body)()),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, treasury_dto_1.BlindCloseShiftDto, Object]),
    __metadata("design:returntype", Promise)
], TreasuryController.prototype, "closeShiftBlind", null);
__decorate([
    (0, common_1.Post)('transfers/:paymentId/confirm'),
    (0, security_decorators_1.RequirePermission)('treasury.cash_shifts', 'A'),
    (0, swagger_1.ApiOperation)({ summary: 'Confirmar en tesorería recepción bancaria de transferencia POS (RF-18)' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('paymentId', common_1.ParseUUIDPipe)),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], TreasuryController.prototype, "confirmTransfer", null);
__decorate([
    (0, common_1.Post)('customer-receipts'),
    (0, security_decorators_1.RequirePermission)('accounting.ar_ap_expenses', 'C'),
    (0, swagger_1.ApiOperation)({
        summary: 'Registrar recaudo de cartera (manual o FIFO automático) o anticipo liberando cupo al instante (RF-21)',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, treasury_dto_1.CreateCustomerReceiptDto, Object]),
    __metadata("design:returntype", Promise)
], TreasuryController.prototype, "registerCustomerReceipt", null);
exports.TreasuryController = TreasuryController = __decorate([
    (0, swagger_1.ApiTags)('Módulo 4 — Caja Ciega, Sangrías y Recaudos de Cartera'),
    (0, swagger_1.ApiBearerAuth)(),
    (0, common_1.Controller)('treasury'),
    __metadata("design:paramtypes", [cash_shift_use_case_1.CashShiftUseCase,
        customer_receipts_use_case_1.CustomerReceiptsUseCase])
], TreasuryController);
//# sourceMappingURL=treasury.controller.js.map