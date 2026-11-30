import { Module } from '@nestjs/common';
import { SecurityModule } from '../security/security.module';
import { PayrollUseCase } from './application/payroll.use-case';
import { PayrollController } from './infra/http/payroll.controller';

@Module({
  imports: [SecurityModule],
  controllers: [PayrollController],
  providers: [PayrollUseCase],
  exports: [PayrollUseCase],
})
export class PayrollModule {}