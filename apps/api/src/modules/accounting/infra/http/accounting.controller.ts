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
import { unwrapOrThrowHttp } from '../../../../shared/infra/http-result';
import { AuthenticatedUser } from '../../../security/domain/auth.types';
import {
  CurrentUser,
  RequirePermission,
} from '../../../security/infra/http/decorators/security.decorators';
import {
  AccountingArApUseCase,
  AgingBucketsSummary,
} from '../../application/accounting-ar-ap.use-case';
import {
  PayAccountPayableDto,
  RegisterExpenseDto,
} from './dto/accounting.dto';

@ApiTags('Módulo 5 — Gastos, Cartera (CxC), Proveedores (CxP) y Flujo de Caja')
@ApiBearerAuth()
@Controller('accounting')
export class AccountingController {
  constructor(private readonly accounting: AccountingArApUseCase) {}

  @Post('expenses')
  @RequirePermission('accounting.ar_ap_expenses', 'C')
  @ApiOperation({
    summary: 'Registrar gasto operativo o de caja menor bloqueando facturas duplicadas (RF-22)',
  })
  async registerExpense(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: RegisterExpenseDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.accounting.registerExpense(actor, dto, req.ip),
    );
  }

  @Get('expenses')
  @RequirePermission('accounting.ar_ap_expenses', 'L')
  @ApiOperation({ summary: 'Consultar gastos operativos por sucursal, tipo y rango de fechas' })
  listExpenses(
    @Query('branchId') branchId?: string,
    @Query('costType') costType?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    return this.accounting.listExpenses({ branchId, costType, from, to });
  }

  @Get('ar/aging')
  @RequirePermission('accounting.ar_ap_expenses', 'L')
  @ApiOperation({
    summary: 'Reporte de Cartera CxC clasificada por edades (Corriente, 1-30, 31-60, 61-90, >90 días) (RF-23)',
  })
  getArAging(
    @Query('customerId') customerId?: string,
  ): Promise<{
    summary: AgingBucketsSummary;
    items: Array<Record<string, unknown>>;
  }> {
    return this.accounting.getAccountsReceivableAging(customerId);
  }

  @Post('ar/sync-overdue-blocks')
  @RequirePermission('accounting.ar_ap_expenses', 'A')
  @ApiOperation({
    summary: 'Sincronizar cartera vencida y activar bloqueo automático en POS por mora (RF-23)',
  })
  syncOverdueBlocks(
    @CurrentUser() actor: AuthenticatedUser,
    @Req() req: Request,
  ) {
    return this.accounting.syncOverdueCustomerBlocks(actor, req.ip);
  }

  @Get('ap')
  @RequirePermission('accounting.ar_ap_expenses', 'L')
  @ApiOperation({
    summary: 'Calendario de Cuentas por Pagar con alertas de descuento por pronto pago (RF-24)',
  })
  listAp(@Query('supplierId') supplierId?: string) {
    return this.accounting.listAccountsPayable(supplierId);
  }

  @Post('ap/:accountPayableId/pay')
  @RequirePermission('accounting.ar_ap_expenses', 'A')
  @ApiOperation({ summary: 'Registrar pago/egreso a proveedor con descuento por pronto pago (RF-24)' })
  async payAp(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('accountPayableId', ParseUUIDPipe) accountPayableId: string,
    @Body() dto: PayAccountPayableDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.accounting.payAccountPayable(
        actor,
        accountPayableId,
        dto,
        req.ip,
      ),
    );
  }

  @Get('cash-flow/projected')
  @RequirePermission('accounting.ar_ap_expenses', 'L')
  @ApiOperation({
    summary: 'Flujo de caja proyectado semanal cruzando CxC por recaudar vs CxP programadas (RF-24)',
  })
  getProjectedCashFlow(@Query('horizonDays') horizonDaysRaw?: string) {
    return this.accounting.getProjectedCashFlow(
      horizonDaysRaw ? Number(horizonDaysRaw) : 30,
    );
  }
}