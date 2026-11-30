import { Module } from '@nestjs/common';
import { SecurityModule } from '../security/security.module';
import { AccountingArApUseCase } from './application/accounting-ar-ap.use-case';
import { AccountingController } from './infra/http/accounting.controller';

@Module({
  imports: [SecurityModule],
  controllers: [AccountingController],
  providers: [AccountingArApUseCase],
  exports: [AccountingArApUseCase],
})
export class AccountingModule {}