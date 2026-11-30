import { Module } from '@nestjs/common';
import { SecurityModule } from '../security/security.module';
import { CatalogUseCase } from './application/catalog.use-case';
import { InventoryLedgerService } from './application/inventory-ledger.service';
import { KitUseCase } from './application/kit.use-case';
import { UomShrinkageUseCase } from './application/uom-shrinkage.use-case';
import { InventoryCatalogController } from './infra/http/inventory-catalog.controller';

@Module({
  imports: [SecurityModule],
  controllers: [InventoryCatalogController],
  providers: [
    InventoryLedgerService,
    CatalogUseCase,
    UomShrinkageUseCase,
    KitUseCase,
  ],
  exports: [InventoryLedgerService, KitUseCase, UomShrinkageUseCase],
})
export class InventoryModule {}