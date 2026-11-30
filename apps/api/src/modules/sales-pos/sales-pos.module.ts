import { Module } from '@nestjs/common';
import { InventoryModule } from '../inventory/inventory.module';
import { SecurityModule } from '../security/security.module';
import { CustodyUseCase } from './application/custody.use-case';
import { CustomerPricingUseCase } from './application/customer-pricing.use-case';
import { DispatchGateUseCase } from './application/dispatch-gate.use-case';
import { OfflineContingencyUseCase } from './application/offline-contingency.use-case';
import { PosInvoicingUseCase } from './application/pos-invoicing.use-case';
import { QuotesPresalesUseCase } from './application/quotes-presales.use-case';
import { ReturnsCreditNotesUseCase } from './application/returns-credit-notes.use-case';
import { SalesOperationsController } from './infra/http/sales-operations.controller';
import { SalesPosController } from './infra/http/sales-pos.controller';

@Module({
  imports: [SecurityModule, InventoryModule],
  controllers: [SalesPosController, SalesOperationsController],
  providers: [
    CustomerPricingUseCase,
    QuotesPresalesUseCase,
    PosInvoicingUseCase,
    CustodyUseCase,
    DispatchGateUseCase,
    ReturnsCreditNotesUseCase,
    OfflineContingencyUseCase,
  ],
  exports: [
    CustomerPricingUseCase,
    PosInvoicingUseCase,
    CustodyUseCase,
    DispatchGateUseCase,
  ],
})
export class SalesPosModule {}