import { Module } from '@nestjs/common';
import { SecurityModule } from '../security/security.module';
import { CatalogUseCase } from './application/catalog.use-case';
import { InventoryLedgerService } from './application/inventory-ledger.service';
import { KardexSerialsUseCase } from './application/kardex-serials.use-case';
import { KitUseCase } from './application/kit.use-case';
import { ProcurementUseCase } from './application/procurement.use-case';
import { TransfersCountsUseCase } from './application/transfers-counts.use-case';
import { UomShrinkageUseCase } from './application/uom-shrinkage.use-case';
import { InventoryCatalogController } from './infra/http/inventory-catalog.controller';
import { InventoryOperationsController } from './infra/http/inventory-operations.controller';

@Module({
  imports: [SecurityModule],
  controllers: [InventoryCatalogController, InventoryOperationsController],
  providers: [
    InventoryLedgerService,
    CatalogUseCase,
    UomShrinkageUseCase,
    KitUseCase,
    ProcurementUseCase,
    KardexSerialsUseCase,
    TransfersCountsUseCase,
  ],
  exports: [InventoryLedgerService, KitUseCase, UomShrinkageUseCase],
})
export class InventoryModule {}