import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { unwrapOrThrowHttp } from '../../../../../shared/infra/http-result';
import { AuthenticatedUser } from '../../../../security/domain/auth.types';
import {
  CurrentUser,
  RequirePermission,
} from '../../../../security/infra/http/decorators/security.decorators';
import {
  BiAnalyticsUseCase,
  ParetoAbcItem,
} from '../../bi-analytics.use-case';
import { PeriodClosingUseCase } from '../../period-closing.use-case';
import {
  CloseAccountingPeriodDto,
  ResolveFraudAlertDto,
} from './dto/bi-audit.dto';

@ApiTags('Módulo 7 — BI Gerencial, Rentabilidad ABC, Antifraude y Cierre Contable')
@ApiBearerAuth()
@Controller('bi-audit')
export class BiAuditController {
  constructor(
    private readonly biAnalytics: BiAnalyticsUseCase,
    private readonly periodClosing: PeriodClosingUseCase,
  ) {}

  @Get('dashboard')
  @RequirePermission('bi.audit', 'L')
  @ApiOperation({ summary: 'Dashboard Gerencial en tiempo real con KPIs consolidados (RF-28)' })
  getDashboard(
    @Query('branchId') branchId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.biAnalytics.getExecutiveDashboard({ branchId, from, to });
  }

  @Get('profitability-abc')
  @RequirePermission('bi.audit', 'L')
  @ApiOperation({
    summary: 'Análisis de rentabilidad, rotación, Pareto ABC e inventario "hueso" (RF-29)',
  })
  getProfitabilityAbc(
    @Query('branchId') branchId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ): Promise<{
    periodDays: number;
    summary: {
      totalNetRevenue: string;
      totalCogs: string;
      totalGrossProfit: string;
      overallGrossMarginPct: string;
      deadStockValuation: string;
    };
    paretoAbc: ParetoAbcItem[];
    deadStockBoneInventory: Array<Record<string, unknown>>;
  }> {
    return this.biAnalytics.getProfitabilityAndAbcReport({ branchId, from, to });
  }

  @Get('fraud-red-flags')
  @RequirePermission('bi.audit', 'L')
  @ApiOperation({
    summary: 'Consola de banderas rojas antifraude y métricas conductuales (RF-30 / CB-07)',
  })
  getFraudRedFlags(@Query('onlyUnresolved') onlyUnresolvedRaw?: string) {
    return this.biAnalytics.getFraudRedFlagsReport(onlyUnresolvedRaw !== 'false');
  }

  @Post('fraud-alerts/:alertId/resolve')
  @RequirePermission('bi.audit', 'A')
  @ApiOperation({ summary: 'Marcar alerta antifraude como investigada y resuelta (RF-30)' })
  async resolveAlert(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('alertId', ParseUUIDPipe) alertId: string,
    @Body() dto: ResolveFraudAlertDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.biAnalytics.resolveFraudAlert(
        actor,
        alertId,
        dto.resolutionNotes,
        req.ip,
      ),
    );
  }

  @Get('periods')
  @RequirePermission('bi.audit', 'L')
  @ApiOperation({ summary: 'Listar historial de periodos contables cerrados y abiertos (RF-31)' })
  listPeriods() {
    return this.periodClosing.listPeriods();
  }

  @Get('periods/:year/:month/fiscal-package')
  @RequirePermission('bi.audit', 'L')
  @ApiOperation({
    summary: 'Previsualizar/exportar libros auxiliares fiscales y CSV contable del mes (RF-31)',
  })
  getFiscalPackage(
    @Param('year') year: string,
    @Param('month') month: string,
  ) {
    return this.periodClosing.buildFiscalAuxiliaryPackage(
      Number(year),
      Number(month),
    );
  }

  @Post('periods/close')
  @RequirePermission('bi.audit', 'A')
  @ApiOperation({
    summary: 'Ejecutar cierre definitivo mensual/fiscal validando cajas, DIAN y traslados (RF-31)',
  })
  async closePeriod(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CloseAccountingPeriodDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.periodClosing.closeAccountingPeriod(actor, dto, req.ip),
    );
  }
}