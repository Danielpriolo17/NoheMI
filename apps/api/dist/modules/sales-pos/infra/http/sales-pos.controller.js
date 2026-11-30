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
exports.SalesPosController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const http_result_1 = require("../../../../shared/infra/http-result");
const security_decorators_1 = require("../../../security/infra/http/decorators/security.decorators");
const customer_pricing_use_case_1 = require("../../application/customer-pricing.use-case");
const pos_invoicing_use_case_1 = require("../../application/pos-invoicing.use-case");
const quotes_presales_use_case_1 = require("../../application/quotes-presales.use-case");
const sales_pos_dto_1 = require("./dto/sales-pos.dto");
let SalesPosController = class SalesPosController {
    customerPricing;
    quotesPresales;
    posInvoicing;
    constructor(customerPricing, quotesPresales, posInvoicing) {
        this.customerPricing = customerPricing;
        this.quotesPresales = quotesPresales;
        this.posInvoicing = posInvoicing;
    }
    async createPriceList(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.customerPricing.createPriceList(actor, dto, req.ip));
    }
    async upsertPriceListItem(actor, priceListId, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.customerPricing.upsertPriceListItem(actor, { ...dto, priceListId }, req.ip));
    }
    listPriceLists() {
        return this.customerPricing.listPriceLists();
    }
    async createCustomer(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.customerPricing.createCustomer(actor, dto, req.ip));
    }
    searchCustomers(query = '') {
        return this.customerPricing.searchCustomers(query);
    }
    async getCreditStatus(customerId) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.customerPricing.evaluateCreditStatus(customerId));
    }
    async createQuoteOrPresale(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.quotesPresales.createQuoteOrPresale(actor, dto, req.ip));
    }
    async loadQuoteForPos(quoteNumber) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.quotesPresales.loadForPosCheckout(quoteNumber));
    }
    async createInvoice(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.posInvoicing.createInvoice(actor, dto, req.ip));
    }
    async getInvoice(invoiceId) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.posInvoicing.getInvoiceDetail(invoiceId));
    }
    async logCartRemoval(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.posInvoicing.logCartItemRemoval(actor, dto, req.ip));
    }
};
exports.SalesPosController = SalesPosController;
__decorate([
    (0, common_1.Post)('price-lists'),
    (0, security_decorators_1.RequirePermission)('inventory.costs', 'C'),
    (0, swagger_1.ApiOperation)({ summary: 'Crear lista de precios por segmento comercial (RF-12)' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, sales_pos_dto_1.CreatePriceListDto, Object]),
    __metadata("design:returntype", Promise)
], SalesPosController.prototype, "createPriceList", null);
__decorate([
    (0, common_1.Put)('price-lists/:priceListId/items'),
    (0, security_decorators_1.RequirePermission)('inventory.costs', 'E'),
    (0, swagger_1.ApiOperation)({ summary: 'Configurar precio por volumen y tope de descuento en lista (RF-12)' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('priceListId', common_1.ParseUUIDPipe)),
    __param(2, (0, common_1.Body)()),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, sales_pos_dto_1.UpsertPriceListItemDto, Object]),
    __metadata("design:returntype", Promise)
], SalesPosController.prototype, "upsertPriceListItem", null);
__decorate([
    (0, common_1.Get)('price-lists'),
    (0, security_decorators_1.RequirePermission)('sales.quotes', 'L'),
    (0, swagger_1.ApiOperation)({ summary: 'Listar listas de precios activas' }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], SalesPosController.prototype, "listPriceLists", null);
__decorate([
    (0, common_1.Post)('customers'),
    (0, security_decorators_1.RequirePermission)('sales.quotes', 'C'),
    (0, swagger_1.ApiOperation)({ summary: 'Registrar cliente con segmento, cupo y autorizados a retirar (RF-12)' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, sales_pos_dto_1.CreateCustomerDto, Object]),
    __metadata("design:returntype", Promise)
], SalesPosController.prototype, "createCustomer", null);
__decorate([
    (0, common_1.Get)('customers'),
    (0, security_decorators_1.RequirePermission)('sales.quotes', 'L'),
    (0, swagger_1.ApiOperation)({ summary: 'Buscar clientes por NIT/cédula o nombre' }),
    __param(0, (0, common_1.Query)('q')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], SalesPosController.prototype, "searchCustomers", null);
__decorate([
    (0, common_1.Get)('customers/:customerId/credit-status'),
    (0, security_decorators_1.RequirePermission)('accounting.ar_ap_expenses', 'L'),
    (0, swagger_1.ApiOperation)({ summary: 'Consultar estado en vivo de cupo de crédito y bloqueo por mora (RF-12, RF-23)' }),
    __param(0, (0, common_1.Param)('customerId', common_1.ParseUUIDPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], SalesPosController.prototype, "getCreditStatus", null);
__decorate([
    (0, common_1.Post)('quotes'),
    (0, security_decorators_1.RequirePermission)('sales.quotes', 'C'),
    (0, swagger_1.ApiOperation)({ summary: 'Crear Cotización formal o Ticket de Preventa con código de barras (RF-13, RF-14a)' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, sales_pos_dto_1.CreateQuoteOrPresaleDto, Object]),
    __metadata("design:returntype", Promise)
], SalesPosController.prototype, "createQuoteOrPresale", null);
__decorate([
    (0, common_1.Get)('quotes/lookup/:quoteNumber'),
    (0, security_decorators_1.RequirePermission)('sales.quotes', 'L'),
    (0, swagger_1.ApiOperation)({
        summary: 'Cargar cotización o ticket de preventa en caja (recalcula precios vigentes si expiró)',
    }),
    __param(0, (0, common_1.Param)('quoteNumber')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], SalesPosController.prototype, "loadQuoteForPos", null);
__decorate([
    (0, common_1.Post)('invoices'),
    (0, security_decorators_1.RequirePermission)('pos.invoicing', 'C'),
    (0, swagger_1.ApiOperation)({
        summary: 'Emitir Factura POS / Electrónica o Contingencia con bloqueo CB-04, margen CB-07, Kits, Custodia y QR de portería',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, sales_pos_dto_1.CreatePosInvoiceDto, Object]),
    __metadata("design:returntype", Promise)
], SalesPosController.prototype, "createInvoice", null);
__decorate([
    (0, common_1.Get)('invoices/:invoiceId'),
    (0, security_decorators_1.RequirePermission)('pos.invoicing', 'L'),
    (0, swagger_1.ApiOperation)({ summary: 'Consultar detalle completo de factura (costos enmascarados según RBAC)' }),
    __param(0, (0, common_1.Param)('invoiceId', common_1.ParseUUIDPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], SalesPosController.prototype, "getInvoice", null);
__decorate([
    (0, common_1.Post)('cart-removals'),
    (0, security_decorators_1.RequirePermission)('pos.invoicing', 'C'),
    (0, swagger_1.ApiOperation)({
        summary: 'Registrar eliminación de ítem escaneado del carrito (dispara bandera roja CB-07 al superar umbral)',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, sales_pos_dto_1.LogCartItemRemovalDto, Object]),
    __metadata("design:returntype", Promise)
], SalesPosController.prototype, "logCartRemoval", null);
exports.SalesPosController = SalesPosController = __decorate([
    (0, swagger_1.ApiTags)('Módulo 3 — Clientes, Precios, Cotizaciones y Facturación POS'),
    (0, swagger_1.ApiBearerAuth)(),
    (0, common_1.Controller)('sales-pos'),
    __metadata("design:paramtypes", [customer_pricing_use_case_1.CustomerPricingUseCase,
        quotes_presales_use_case_1.QuotesPresalesUseCase,
        pos_invoicing_use_case_1.PosInvoicingUseCase])
], SalesPosController);
//# sourceMappingURL=sales-pos.controller.js.map