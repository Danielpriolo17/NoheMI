"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TreasuryModule = void 0;
const common_1 = require("@nestjs/common");
const security_module_1 = require("../security/security.module");
const cash_shift_use_case_1 = require("./application/cash-shift.use-case");
const customer_receipts_use_case_1 = require("./application/customer-receipts.use-case");
const treasury_controller_1 = require("./infra/http/treasury.controller");
let TreasuryModule = class TreasuryModule {
};
exports.TreasuryModule = TreasuryModule;
exports.TreasuryModule = TreasuryModule = __decorate([
    (0, common_1.Module)({
        imports: [security_module_1.SecurityModule],
        controllers: [treasury_controller_1.TreasuryController],
        providers: [cash_shift_use_case_1.CashShiftUseCase, customer_receipts_use_case_1.CustomerReceiptsUseCase],
        exports: [cash_shift_use_case_1.CashShiftUseCase, customer_receipts_use_case_1.CustomerReceiptsUseCase],
    })
], TreasuryModule);
//# sourceMappingURL=treasury.module.js.map