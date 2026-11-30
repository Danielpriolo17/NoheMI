"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.SalesPosModule = void 0;
const common_1 = require("@nestjs/common");
const inventory_module_1 = require("../inventory/inventory.module");
const security_module_1 = require("../security/security.module");
const customer_pricing_use_case_1 = require("./application/customer-pricing.use-case");
const pos_invoicing_use_case_1 = require("./application/pos-invoicing.use-case");
const quotes_presales_use_case_1 = require("./application/quotes-presales.use-case");
const sales_pos_controller_1 = require("./infra/http/sales-pos.controller");
let SalesPosModule = class SalesPosModule {
};
exports.SalesPosModule = SalesPosModule;
exports.SalesPosModule = SalesPosModule = __decorate([
    (0, common_1.Module)({
        imports: [security_module_1.SecurityModule, inventory_module_1.InventoryModule],
        controllers: [sales_pos_controller_1.SalesPosController],
        providers: [
            customer_pricing_use_case_1.CustomerPricingUseCase,
            quotes_presales_use_case_1.QuotesPresalesUseCase,
            pos_invoicing_use_case_1.PosInvoicingUseCase,
        ],
        exports: [customer_pricing_use_case_1.CustomerPricingUseCase, pos_invoicing_use_case_1.PosInvoicingUseCase],
    })
], SalesPosModule);
//# sourceMappingURL=sales-pos.module.js.map