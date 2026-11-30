"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AccountingModule = void 0;
const common_1 = require("@nestjs/common");
const security_module_1 = require("../security/security.module");
const accounting_ar_ap_use_case_1 = require("./application/accounting-ar-ap.use-case");
const accounting_controller_1 = require("./infra/http/accounting.controller");
let AccountingModule = class AccountingModule {
};
exports.AccountingModule = AccountingModule;
exports.AccountingModule = AccountingModule = __decorate([
    (0, common_1.Module)({
        imports: [security_module_1.SecurityModule],
        controllers: [accounting_controller_1.AccountingController],
        providers: [accounting_ar_ap_use_case_1.AccountingArApUseCase],
        exports: [accounting_ar_ap_use_case_1.AccountingArApUseCase],
    })
], AccountingModule);
//# sourceMappingURL=accounting.module.js.map