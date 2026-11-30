import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AccountingModule } from './modules/accounting/accounting.module';
import { BiAuditModule } from './modules/bi-audit/bi-audit.module';
import { InventoryModule } from './modules/inventory/inventory.module';
import { PayrollModule } from './modules/payroll/payroll.module';
import { SalesPosModule } from './modules/sales-pos/sales-pos.module';
import { JwtAuthGuard } from './modules/security/infra/http/guards/jwt-auth.guard';
import { RbacGuard } from './modules/security/infra/http/guards/rbac.guard';
import { SensitiveMaskingInterceptor } from './modules/security/infra/http/interceptors/sensitive-masking.interceptor';
import { SecurityModule } from './modules/security/security.module';
import { TreasuryModule } from './modules/treasury/treasury.module';
import { SharedModule } from './shared/infra/shared.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    ThrottlerModule.forRoot([{ ttl: 60000, limit: 120 }]),
    SharedModule,
    SecurityModule,
    InventoryModule,
    SalesPosModule,
    TreasuryModule,
    AccountingModule,
    PayrollModule,
    BiAuditModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RbacGuard },
    { provide: APP_INTERCEPTOR, useClass: SensitiveMaskingInterceptor },
  ],
})
export class AppModule {}