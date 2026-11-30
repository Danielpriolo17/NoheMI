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
exports.SalesOperationsController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const client_1 = require("@prisma/client");
const http_result_1 = require("../../../../shared/infra/http-result");
const security_decorators_1 = require("../../../security/infra/http/decorators/security.decorators");
const custody_use_case_1 = require("../../application/custody.use-case");
const dispatch_gate_use_case_1 = require("../../application/dispatch-gate.use-case");
const offline_contingency_use_case_1 = require("../../application/offline-contingency.use-case");
const returns_credit_notes_use_case_1 = require("../../application/returns-credit-notes.use-case");
const sales_operations_dto_1 = require("./dto/sales-operations.dto");
let SalesOperationsController = class SalesOperationsController {
    custody;
    dispatchGate;
    returnsCn;
    offlineSync;
    constructor(custody, dispatchGate, returnsCn, offlineSync) {
        this.custody = custody;
        this.dispatchGate = dispatchGate;
        this.returnsCn = returnsCn;
        this.offlineSync = offlineSync;
    }
    async issueCustodyVoucher(actor, invoiceId, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.custody.issuePartialDeliveryVoucher(actor, { ...dto, invoiceId }, req.ip));
    }
    getPendingCustody(customerId, maxStorageDaysRaw) {
        return this.custody.getPendingCustodyReport({
            customerId,
            maxStorageDays: maxStorageDaysRaw ? Number(maxStorageDaysRaw) : 30,
        });
    }
    listDispatches(status, zone) {
        return this.dispatchGate.listDispatchOrders({ status, zone });
    }
    async assignRoute(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.dispatchGate.assignRouteAndVehicle(actor, dto, req.ip));
    }
    async updateDispatchStatus(actor, dispatchOrderId, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.dispatchGate.updateDispatchStatus(actor, dispatchOrderId, dto, req.ip));
    }
    async scanGatePass(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.dispatchGate.scanGatePass(actor, dto.gatePassToken, req.ip));
    }
    async reportPhantomStock(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.dispatchGate.reportPhantomStock(actor, dto, req.ip));
    }
    async voidInvoice(actor, invoiceId, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.returnsCn.voidPreTransmissionInvoice(actor, {
            invoiceId,
            reason: dto.reason,
            supervisorOverrideToken: dto.supervisorOverrideToken,
        }, req.ip));
    }
    async issueCreditNote(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.returnsCn.issueCreditNote(actor, dto, req.ip));
    }
    syncOfflineBatch(actor, dto, req) {
        return this.offlineSync.syncOfflineBatch(actor, dto.invoices, req.ip);
    }
    transmitPending(actor, branchId, req) {
        return this.offlineSync.transmitPendingElectronicInvoices(actor, branchId, req?.ip);
    }
};
exports.SalesOperationsController = SalesOperationsController;
__decorate([
    (0, common_1.Post)('invoices/:invoiceId/custody-vouchers'),
    (0, security_decorators_1.RequirePermission)('logistics.dispatch', 'C'),
    (0, swagger_1.ApiOperation)({
        summary: 'Emitir Vale de Retiro Parcial validando autorizados y rebajando custodia en Kardex (RF-15)',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('invoiceId', common_1.ParseUUIDPipe)),
    __param(2, (0, common_1.Body)()),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, sales_operations_dto_1.IssueCustodyVoucherDto, Object]),
    __metadata("design:returntype", Promise)
], SalesOperationsController.prototype, "issueCustodyVoucher", null);
__decorate([
    (0, common_1.Get)('custody/pending'),
    (0, security_decorators_1.RequirePermission)('logistics.dispatch', 'L'),
    (0, swagger_1.ApiOperation)({
        summary: 'Estado de cuenta de material en custodia pendiente con alertas de antigüedad (RF-15)',
    }),
    __param(0, (0, common_1.Query)('customerId')),
    __param(1, (0, common_1.Query)('maxStorageDays')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", void 0)
], SalesOperationsController.prototype, "getPendingCustody", null);
__decorate([
    (0, common_1.Get)('dispatches'),
    (0, security_decorators_1.RequirePermission)('logistics.dispatch', 'L'),
    (0, swagger_1.ApiOperation)({ summary: 'Listar órdenes de despacho filtrables por estado y zona (RF-16)' }),
    __param(0, (0, common_1.Query)('status')),
    __param(1, (0, common_1.Query)('zone')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", void 0)
], SalesOperationsController.prototype, "listDispatches", null);
__decorate([
    (0, common_1.Post)('dispatches/assign-route'),
    (0, security_decorators_1.RequirePermission)('logistics.dispatch', 'E'),
    (0, swagger_1.ApiOperation)({
        summary: 'Agrupar órdenes en manifiesto de ruta validando capacidad en toneladas y m³ (RF-16)',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, sales_operations_dto_1.AssignRouteManifestDto, Object]),
    __metadata("design:returntype", Promise)
], SalesOperationsController.prototype, "assignRoute", null);
__decorate([
    (0, common_1.Put)('dispatches/:dispatchOrderId/status'),
    (0, security_decorators_1.RequirePermission)('logistics.dispatch', 'E'),
    (0, swagger_1.ApiOperation)({
        summary: 'Actualizar estado de despacho y adjuntar prueba de entrega móvil (RF-16)',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('dispatchOrderId', common_1.ParseUUIDPipe)),
    __param(2, (0, common_1.Body)()),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, sales_operations_dto_1.UpdateDispatchStatusDto, Object]),
    __metadata("design:returntype", Promise)
], SalesOperationsController.prototype, "updateDispatchStatus", null);
__decorate([
    (0, common_1.Post)('gate/scan'),
    (0, security_decorators_1.RequirePermission)('logistics.dispatch', 'E'),
    (0, swagger_1.ApiOperation)({
        summary: 'Control de portería por escaneo único de QR (bloquea doble salida con alerta crítica CB-07)',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, sales_operations_dto_1.ScanGatePassDto, Object]),
    __metadata("design:returntype", Promise)
], SalesOperationsController.prototype, "scanGatePass", null);
__decorate([
    (0, common_1.Post)('dispatches/phantom-stock'),
    (0, security_decorators_1.RequirePermission)('logistics.dispatch', 'E'),
    (0, swagger_1.ApiOperation)({
        summary: 'Reportar Stock Fantasma (CB-02): bloquea SKU, crea conteo urgente y sugiere sustitutos',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, sales_operations_dto_1.ReportPhantomStockDto, Object]),
    __metadata("design:returntype", Promise)
], SalesOperationsController.prototype, "reportPhantomStock", null);
__decorate([
    (0, common_1.Post)('invoices/:invoiceId/void'),
    (0, security_decorators_1.RequirePermission)('pos.invoicing', 'N'),
    (0, swagger_1.ApiOperation)({
        summary: 'Anulación controlada pre-transmisión con PIN de supervisor (CB-03)',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('invoiceId', common_1.ParseUUIDPipe)),
    __param(2, (0, common_1.Body)()),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, sales_operations_dto_1.VoidInvoiceDto, Object]),
    __metadata("design:returntype", Promise)
], SalesOperationsController.prototype, "voidInvoice", null);
__decorate([
    (0, common_1.Post)('credit-notes'),
    (0, security_decorators_1.RequirePermission)('sales.returns', 'C'),
    (0, swagger_1.ApiOperation)({
        summary: 'Emitir Nota Crédito por devolución física o cancelación de custodia (RF-17, CB-03, CB-06)',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, sales_operations_dto_1.CreateCreditNoteDto, Object]),
    __metadata("design:returntype", Promise)
], SalesOperationsController.prototype, "issueCreditNote", null);
__decorate([
    (0, common_1.Post)('offline/sync-batch'),
    (0, security_decorators_1.RequirePermission)('pos.invoicing', 'C'),
    (0, swagger_1.ApiOperation)({
        summary: 'Sincronizar en orden FIFO un lote de facturas emitidas en modo contingencia offline (CB-01)',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, sales_operations_dto_1.OfflineSyncBatchDto, Object]),
    __metadata("design:returntype", Promise)
], SalesOperationsController.prototype, "syncOfflineBatch", null);
__decorate([
    (0, common_1.Post)('fiscal/transmit-pending'),
    (0, security_decorators_1.RequirePermission)('fiscal.sequences', 'E'),
    (0, swagger_1.ApiOperation)({
        summary: 'Transmitir en orden estricto facturas locales/contingencia hacia DIAN generando CUFE (CB-01)',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Query)('branchId')),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], SalesOperationsController.prototype, "transmitPending", null);
exports.SalesOperationsController = SalesOperationsController = __decorate([
    (0, swagger_1.ApiTags)('Módulo 3 — Custodia, Despachos/Portería, Notas Crédito y Offline'),
    (0, swagger_1.ApiBearerAuth)(),
    (0, common_1.Controller)('sales-pos'),
    __metadata("design:paramtypes", [custody_use_case_1.CustodyUseCase,
        dispatch_gate_use_case_1.DispatchGateUseCase,
        returns_credit_notes_use_case_1.ReturnsCreditNotesUseCase,
        offline_contingency_use_case_1.OfflineContingencyUseCase])
], SalesOperationsController);
//# sourceMappingURL=sales-operations.controller.js.map