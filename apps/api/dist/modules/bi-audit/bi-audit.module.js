"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BiAuditModule = void 0;
const common_1 = require("@nestjs/common");
const security_module_1 = require("../security/security.module");
const bi_analytics_use_case_1 = require("./application/bi-analytics.use-case");
const period_closing_use_case_1 = require("./application/period-closing.use-case");
let BiAuditModule = class BiAuditModule {
};
exports.BiAuditModule = BiAuditModule;
exports.BiAuditModule = BiAuditModule = __decorate([
    (0, common_1.Module)({
        imports: [security_module_1.SecurityModule],
        providers: [bi_analytics_use_case_1.BiAnalyticsUseCase, period_closing_use_case_1.PeriodClosingUseCase],
        exports: [bi_analytics_use_case_1.BiAnalyticsUseCase, period_closing_use_case_1.PeriodClosingUseCase],
    })
], BiAuditModule);
//# sourceMappingURL=bi-audit.module.js.map