"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AppModule = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const core_1 = require("@nestjs/core");
const throttler_1 = require("@nestjs/throttler");
const accounting_module_1 = require("./modules/accounting/accounting.module");
const bi_audit_module_1 = require("./modules/bi-audit/bi-audit.module");
const inventory_module_1 = require("./modules/inventory/inventory.module");
const payroll_module_1 = require("./modules/payroll/payroll.module");
const sales_pos_module_1 = require("./modules/sales-pos/sales-pos.module");
const jwt_auth_guard_1 = require("./modules/security/infra/http/guards/jwt-auth.guard");
const rbac_guard_1 = require("./modules/security/infra/http/guards/rbac.guard");
const sensitive_masking_interceptor_1 = require("./modules/security/infra/http/interceptors/sensitive-masking.interceptor");
const security_module_1 = require("./modules/security/security.module");
const treasury_module_1 = require("./modules/treasury/treasury.module");
const shared_module_1 = require("./shared/infra/shared.module");
let AppModule = class AppModule {
};
exports.AppModule = AppModule;
exports.AppModule = AppModule = __decorate([
    (0, common_1.Module)({
        imports: [
            config_1.ConfigModule.forRoot({ isGlobal: true }),
            throttler_1.ThrottlerModule.forRoot([{ ttl: 60000, limit: 120 }]),
            shared_module_1.SharedModule,
            security_module_1.SecurityModule,
            inventory_module_1.InventoryModule,
            sales_pos_module_1.SalesPosModule,
            treasury_module_1.TreasuryModule,
            accounting_module_1.AccountingModule,
            payroll_module_1.PayrollModule,
            bi_audit_module_1.BiAuditModule,
        ],
        providers: [
            { provide: core_1.APP_GUARD, useClass: throttler_1.ThrottlerGuard },
            { provide: core_1.APP_GUARD, useClass: jwt_auth_guard_1.JwtAuthGuard },
            { provide: core_1.APP_GUARD, useClass: rbac_guard_1.RbacGuard },
            { provide: core_1.APP_INTERCEPTOR, useClass: sensitive_masking_interceptor_1.SensitiveMaskingInterceptor },
        ],
    })
], AppModule);
//# sourceMappingURL=app.module.js.map