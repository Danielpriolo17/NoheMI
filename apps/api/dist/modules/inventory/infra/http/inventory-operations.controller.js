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
exports.InventoryOperationsController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const http_result_1 = require("../../../../shared/infra/http-result");
const security_decorators_1 = require("../../../security/infra/http/decorators/security.decorators");
const kardex_serials_use_case_1 = require("../../application/kardex-serials.use-case");
const procurement_use_case_1 = require("../../application/procurement.use-case");
const transfers_counts_use_case_1 = require("../../application/transfers-counts.use-case");
const inventory_operations_dto_1 = require("./dto/inventory-operations.dto");
let InventoryOperationsController = class InventoryOperationsController {
    procurement;
    kardexSerials;
    transfersCounts;
    constructor(procurement, kardexSerials, transfersCounts) {
        this.procurement = procurement;
        this.kardexSerials = kardexSerials;
        this.transfersCounts = transfersCounts;
    }
    async createSupplier(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.procurement.createSupplier(actor, dto, req.ip));
    }
    listSuppliers() {
        return this.procurement.listSuppliers();
    }
    async createPurchaseOrder(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.procurement.createPurchaseOrder(actor, dto, req.ip));
    }
    async approvePurchaseOrder(actor, id, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.procurement.approvePurchaseOrder(actor, id, req.ip));
    }
    async getPurchaseOrder(actor, id) {
        const result = await this.procurement.getPurchaseOrderView(actor, id);
        return (0, http_result_1.unwrapOrThrowHttp)(result);
    }
    async registerBlindReceipt(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.procurement.registerBlindReceipt(actor, dto, req.ip));
    }
    async approveReceipt(actor, id, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.procurement.approveDiscrepantReceipt(actor, id, req.ip));
    }
    getKardex(productId, warehouseId, from, to, limitRaw) {
        return this.kardexSerials.getKardex({
            productId,
            warehouseId,
            from,
            to,
            limit: limitRaw ? Number(limitRaw) : 100,
        });
    }
    getReorderSuggestions(warehouseId) {
        return this.kardexSerials.getReorderSuggestions(warehouseId);
    }
    async setThresholds(dto) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.kardexSerials.setStockThresholds(dto));
    }
    async traceSerial(serialNumber) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.kardexSerials.traceSerial(serialNumber));
    }
    async dispatchTransfer(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.transfersCounts.dispatchTransfer(actor, dto, req.ip));
    }
    async confirmTransfer(actor, id, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.transfersCounts.confirmTransferReceipt(actor, id, dto.items, req.ip));
    }
    listOverdueTransfers(maxHoursRaw) {
        return this.transfersCounts.listOverdueTransfers(maxHoursRaw ? Number(maxHoursRaw) : 24);
    }
    async openCycleCount(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.transfersCounts.openCycleCount(actor, dto, req.ip));
    }
    async submitBlindCount(actor, id, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.transfersCounts.submitBlindCount(actor, id, dto, req.ip));
    }
    async approveCycleCount(actor, id, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.transfersCounts.approveAndPostAdjustments(actor, id, dto.defaultReason, req.ip));
    }
};
exports.InventoryOperationsController = InventoryOperationsController;
__decorate([
    (0, common_1.Post)('suppliers'),
    (0, security_decorators_1.RequirePermission)('purchases.orders', 'C'),
    (0, swagger_1.ApiOperation)({ summary: 'Registrar proveedor (RF-08)' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, inventory_operations_dto_1.CreateSupplierDto, Object]),
    __metadata("design:returntype", Promise)
], InventoryOperationsController.prototype, "createSupplier", null);
__decorate([
    (0, common_1.Get)('suppliers'),
    (0, security_decorators_1.RequirePermission)('purchases.orders', 'L'),
    (0, swagger_1.ApiOperation)({ summary: 'Listar proveedores activos' }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], InventoryOperationsController.prototype, "listSuppliers", null);
__decorate([
    (0, common_1.Post)('purchase-orders'),
    (0, security_decorators_1.RequirePermission)('purchases.orders', 'C'),
    (0, swagger_1.ApiOperation)({ summary: 'Crear Orden de Compra (OC) con conversión UM (RF-08)' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, inventory_operations_dto_1.CreatePurchaseOrderDto, Object]),
    __metadata("design:returntype", Promise)
], InventoryOperationsController.prototype, "createPurchaseOrder", null);
__decorate([
    (0, common_1.Post)('purchase-orders/:id/approve'),
    (0, security_decorators_1.RequirePermission)('purchases.orders', 'A'),
    (0, swagger_1.ApiOperation)({ summary: 'Aprobar Orden de Compra para habilitar recepción en bodega' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('id', common_1.ParseUUIDPipe)),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], InventoryOperationsController.prototype, "approvePurchaseOrder", null);
__decorate([
    (0, common_1.Get)('purchase-orders/:id'),
    (0, security_decorators_1.RequirePermission)('purchases.orders', 'L'),
    (0, swagger_1.ApiOperation)({
        summary: 'Consultar OC (oculta cantidades y precios al bodeguero en modo Recepción Ciega)',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('id', common_1.ParseUUIDPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], InventoryOperationsController.prototype, "getPurchaseOrder", null);
__decorate([
    (0, common_1.Post)('goods-receipts'),
    (0, security_decorators_1.RequirePermission)('inventory.receipts', 'C'),
    (0, swagger_1.ApiOperation)({
        summary: 'Registrar recepción ciega contra OC con prorrateo de flete, CPP, series y CxP (RF-08)',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, inventory_operations_dto_1.RegisterBlindReceiptDto, Object]),
    __metadata("design:returntype", Promise)
], InventoryOperationsController.prototype, "registerBlindReceipt", null);
__decorate([
    (0, common_1.Post)('goods-receipts/:id/approve'),
    (0, security_decorators_1.RequirePermission)('inventory.receipts', 'A'),
    (0, swagger_1.ApiOperation)({
        summary: 'Aprobación gerencial de recepción con discrepancias para impactar Kardex y CxP',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('id', common_1.ParseUUIDPipe)),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", Promise)
], InventoryOperationsController.prototype, "approveReceipt", null);
__decorate([
    (0, common_1.Get)('kardex/:productId'),
    (0, security_decorators_1.RequirePermission)('inventory.catalog', 'L'),
    (0, swagger_1.ApiOperation)({ summary: 'Consultar Kardex cronológico valorizado por SKU (RF-09)' }),
    __param(0, (0, common_1.Param)('productId', common_1.ParseUUIDPipe)),
    __param(1, (0, common_1.Query)('warehouseId')),
    __param(2, (0, common_1.Query)('from')),
    __param(3, (0, common_1.Query)('to')),
    __param(4, (0, common_1.Query)('limit')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String, String, String, String]),
    __metadata("design:returntype", void 0)
], InventoryOperationsController.prototype, "getKardex", null);
__decorate([
    (0, common_1.Get)('reorder-suggestions'),
    (0, security_decorators_1.RequirePermission)('purchases.orders', 'L'),
    (0, swagger_1.ApiOperation)({ summary: 'Tablero de sugerencias de compra por quiebre de stock (RF-09)' }),
    __param(0, (0, common_1.Query)('warehouseId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], InventoryOperationsController.prototype, "getReorderSuggestions", null);
__decorate([
    (0, common_1.Put)('stock-thresholds'),
    (0, security_decorators_1.RequirePermission)('inventory.catalog', 'E'),
    (0, swagger_1.ApiOperation)({ summary: 'Parametrizar stock mínimo y máximo por SKU y bodega (RF-09)' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [inventory_operations_dto_1.SetStockThresholdsDto]),
    __metadata("design:returntype", Promise)
], InventoryOperationsController.prototype, "setThresholds", null);
__decorate([
    (0, common_1.Get)('serials/:serialNumber'),
    (0, security_decorators_1.RequirePermission)('inventory.catalog', 'L'),
    (0, swagger_1.ApiOperation)({ summary: 'Certificado de trazabilidad por número de serie (RF-09)' }),
    __param(0, (0, common_1.Param)('serialNumber')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], InventoryOperationsController.prototype, "traceSerial", null);
__decorate([
    (0, common_1.Post)('transfers'),
    (0, security_decorators_1.RequirePermission)('inventory.transfers_counts', 'C'),
    (0, swagger_1.ApiOperation)({ summary: 'Despachar traslado de mercancía hacia bodega virtual En Tránsito (RF-10)' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, inventory_operations_dto_1.DispatchTransferDto, Object]),
    __metadata("design:returntype", Promise)
], InventoryOperationsController.prototype, "dispatchTransfer", null);
__decorate([
    (0, common_1.Post)('transfers/:id/confirm'),
    (0, security_decorators_1.RequirePermission)('inventory.transfers_counts', 'C'),
    (0, swagger_1.ApiOperation)({
        summary: 'Confirmar conteo físico de traslado en destino (retiene faltantes a investigación)',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('id', common_1.ParseUUIDPipe)),
    __param(2, (0, common_1.Body)()),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, inventory_operations_dto_1.ConfirmTransferReceiptDto, Object]),
    __metadata("design:returntype", Promise)
], InventoryOperationsController.prototype, "confirmTransfer", null);
__decorate([
    (0, common_1.Get)('transfers/overdue'),
    (0, security_decorators_1.RequirePermission)('inventory.transfers_counts', 'L'),
    (0, swagger_1.ApiOperation)({ summary: 'Alertas de traslados En Tránsito que superan el tiempo límite' }),
    __param(0, (0, common_1.Query)('maxHours')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], InventoryOperationsController.prototype, "listOverdueTransfers", null);
__decorate([
    (0, common_1.Post)('cycle-counts'),
    (0, security_decorators_1.RequirePermission)('inventory.transfers_counts', 'C'),
    (0, swagger_1.ApiOperation)({ summary: 'Abrir conteo cíclico ABC congelando saldo teórico sin detener tienda (RF-11)' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, inventory_operations_dto_1.OpenCycleCountDto, Object]),
    __metadata("design:returntype", Promise)
], InventoryOperationsController.prototype, "openCycleCount", null);
__decorate([
    (0, common_1.Post)('cycle-counts/:id/submit'),
    (0, security_decorators_1.RequirePermission)('inventory.transfers_counts', 'C'),
    (0, swagger_1.ApiOperation)({
        summary: 'Registrar 1er conteo ciego o 2do reconteo automático si supera tolerancia (RF-11)',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('id', common_1.ParseUUIDPipe)),
    __param(2, (0, common_1.Body)()),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, inventory_operations_dto_1.SubmitBlindCountDto, Object]),
    __metadata("design:returntype", Promise)
], InventoryOperationsController.prototype, "submitBlindCount", null);
__decorate([
    (0, common_1.Post)('cycle-counts/:id/approve'),
    (0, security_decorators_1.RequirePermission)('inventory.adjustments', 'A'),
    (0, swagger_1.ApiOperation)({
        summary: 'Aprobar ajustes del conteo cíclico, afectar Kardex, calcular IRA y desbloquear CB-02',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('id', common_1.ParseUUIDPipe)),
    __param(2, (0, common_1.Body)()),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, inventory_operations_dto_1.ApproveCycleCountDto, Object]),
    __metadata("design:returntype", Promise)
], InventoryOperationsController.prototype, "approveCycleCount", null);
exports.InventoryOperationsController = InventoryOperationsController = __decorate([
    (0, swagger_1.ApiTags)('Módulo 2 — Compras, Recepción Ciega, Kardex, Traslados y Conteos'),
    (0, swagger_1.ApiBearerAuth)(),
    (0, common_1.Controller)('inventory'),
    __metadata("design:paramtypes", [procurement_use_case_1.ProcurementUseCase,
        kardex_serials_use_case_1.KardexSerialsUseCase,
        transfers_counts_use_case_1.TransfersCountsUseCase])
], InventoryOperationsController);
//# sourceMappingURL=inventory-operations.controller.js.map