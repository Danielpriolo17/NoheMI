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
const custody_use_case_1 = require("./application/custody.use-case");
const customer_pricing_use_case_1 = require("./application/customer-pricing.use-case");
const dispatch_gate_use_case_1 = require("./application/dispatch-gate.use-case");
const offline_contingency_use_case_1 = require("./application/offline-contingency.use-case");
const pos_invoicing_use_case_1 = require("./application/pos-invoicing.use-case");
const quotes_presales_use_case_1 = require("./application/quotes-presales.use-case");
const returns_credit_notes_use_case_1 = require("./application/returns-credit-notes.use-case");
const sales_operations_controller_1 = require("./infra/http/sales-operations.controller");
const sales_pos_controller_1 = require("./infra/http/sales-pos.controller");
let SalesPosModule = class SalesPosModule {
};
exports.SalesPosModule = SalesPosModule;
exports.SalesPosModule = SalesPosModule = __decorate([
    (0, common_1.Module)({
        imports: [security_module_1.SecurityModule, inventory_module_1.InventoryModule],
        controllers: [sales_pos_controller_1.SalesPosController, sales_operations_controller_1.SalesOperationsController],
        providers: [
            customer_pricing_use_case_1.CustomerPricingUseCase,
            quotes_presales_use_case_1.QuotesPresalesUseCase,
            pos_invoicing_use_case_1.PosInvoicingUseCase,
            custody_use_case_1.CustodyUseCase,
            dispatch_gate_use_case_1.DispatchGateUseCase,
            returns_credit_notes_use_case_1.ReturnsCreditNotesUseCase,
            offline_contingency_use_case_1.OfflineContingencyUseCase,
        ],
        exports: [
            customer_pricing_use_case_1.CustomerPricingUseCase,
            pos_invoicing_use_case_1.PosInvoicingUseCase,
            custody_use_case_1.CustodyUseCase,
            dispatch_gate_use_case_1.DispatchGateUseCase,
        ],
    })
], SalesPosModule);
//# sourceMappingURL=sales-pos.module.js.map