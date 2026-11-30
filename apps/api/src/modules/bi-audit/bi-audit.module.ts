import { Module } from '@nestjs/common';
import { SecurityModule } from '../security/security.module';
import { BiAnalyticsUseCase } from './application/bi-analytics.use-case';
import { PeriodClosingUseCase } from './application/period-closing.use-case';

@Module({
  imports: [SecurityModule],
  providers: [BiAnalyticsUseCase, PeriodClosingUseCase],
  exports: [BiAnalyticsUseCase, PeriodClosingUseCase],
})
export class BiAuditModule {}