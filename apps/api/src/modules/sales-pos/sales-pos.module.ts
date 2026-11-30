import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { SecurityModule } from '../security/security.module';
import { CustomerPricingUseCase } from './application/customer-pricing.use-case';
import { PosInvoicingUseCase } from './application/pos-invoicing.use-case';
import { QuotesPresalesUseCase } from './application/quotes-presales.use-case';
import { SalesPosController } from './infra/http/sales-pos.controller';

@Module({
  imports: [SecurityModule, InventoryModule],
  controllers: [SalesPosController],
  providers: [
    CustomerPricingUseCase,
    QuotesPresalesUseCase,
    PosInvoicingUseCase,
  ],
  exports: [CustomerPricingUseCase, PosInvoicingUseCase],
})
export class SalesPosModule {}