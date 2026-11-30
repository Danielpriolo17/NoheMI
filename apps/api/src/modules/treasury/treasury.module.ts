import { Module } from '@nestjs/common';
import { SecurityModule } from '../security/security.module';
import { CashShiftUseCase } from './application/cash-shift.use-case';
import { CustomerReceiptsUseCase } from './application/customer-receipts.use-case';
import { TreasuryController } from './infra/http/treasury.controller';

@Module({
  imports: [SecurityModule],
  controllers: [TreasuryController],
  providers: [CashShiftUseCase, CustomerReceiptsUseCase],
  exports: [CashShiftUseCase, CustomerReceiptsUseCase],
})
export class TreasuryModule {}