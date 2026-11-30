"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.InventoryModule = void 0;
const common_1 = require("@nestjs/common");
const security_module_1 = require("../security/security.module");
const catalog_use_case_1 = require("./application/catalog.use-case");
const inventory_ledger_service_1 = require("./application/inventory-ledger.service");
const kit_use_case_1 = require("./application/kit.use-case");
const uom_shrinkage_use_case_1 = require("./application/uom-shrinkage.use-case");
const inventory_catalog_controller_1 = require("./infra/http/inventory-catalog.controller");
let InventoryModule = class InventoryModule {
};
exports.InventoryModule = InventoryModule;
exports.InventoryModule = InventoryModule = __decorate([
    (0, common_1.Module)({
        imports: [security_module_1.SecurityModule],
        controllers: [inventory_catalog_controller_1.InventoryCatalogController],
        providers: [
            inventory_ledger_service_1.InventoryLedgerService,
            catalog_use_case_1.CatalogUseCase,
            uom_shrinkage_use_case_1.UomShrinkageUseCase,
            kit_use_case_1.KitUseCase,
        ],
        exports: [inventory_ledger_service_1.InventoryLedgerService, kit_use_case_1.KitUseCase, uom_shrinkage_use_case_1.UomShrinkageUseCase],
    })
], InventoryModule);
//# sourceMappingURL=inventory.module.js.map