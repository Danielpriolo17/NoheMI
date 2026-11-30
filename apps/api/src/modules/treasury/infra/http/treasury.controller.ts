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
import { CashShiftStatus } from '@prisma/client';
import { Request } from 'express';
import { unwrapOrThrowHttp } from '../../../../shared/infra/http-result';
import { AuthenticatedUser } from '../../../security/domain/auth.types';
import {
  CurrentUser,
  RequirePermission,
} from '../../../security/infra/http/decorators/security.decorators';
import { CashShiftUseCase } from '../../application/cash-shift.use-case';
import { CustomerReceiptsUseCase } from '../../application/customer-receipts.use-case';
import {
  BlindCloseShiftDto,
  CreateCustomerReceiptDto,
  OpenCashShiftDto,
  RegisterCashDropDto,
} from './dto/treasury.dto';

@ApiTags('Módulo 4 — Caja Ciega, Sangrías y Recaudos de Cartera')
@ApiBearerAuth()
@Controller('treasury')
export class TreasuryController {
  constructor(
    private readonly cashShift: CashShiftUseCase,
    private readonly receipts: CustomerReceiptsUseCase,
  ) {}

  @Post('cash-shifts/open')
  @RequirePermission('treasury.cash_shifts', 'C')
  @ApiOperation({ summary: 'Abrir turno de caja en terminal POS con base inicial (RF-18)' })
  async openShift(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: OpenCashShiftDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(await this.cashShift.openShift(actor, dto, req.ip));
  }

  @Get('cash-shifts')
  @RequirePermission('treasury.cash_shifts', 'L')
  @ApiOperation({ summary: 'Listar turnos de caja (teóricos ocultos automáticamente para cajeros)' })
  listShifts(
    @Query('branchId') branchId?: string,
    @Query('terminalId') terminalId?: string,
    @Query('status') status?: CashShiftStatus,
  ) {
    return this.cashShift.listShifts({ branchId, terminalId, status });
  }

  @Get('cash-shifts/:shiftId/safety-status')
  @RequirePermission('treasury.cash_shifts', 'L')
  @ApiOperation({
    summary: 'Verificar alerta obligatoria de sangría por tope de efectivo sin exponer teórico al cajero (RF-19)',
  })
  async getSafetyStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('shiftId', ParseUUIDPipe) shiftId: string,
  ) {
    return unwrapOrThrowHttp(
      await this.cashShift.getShiftSafetyStatus(actor, shiftId),
    );
  }

  @Post('cash-shifts/:shiftId/drops')
  @RequirePermission('treasury.cash_drops', 'C')
  @ApiOperation({
    summary: 'Registrar sangría de efectivo con doble confirmación digital y PIN del tesorero/admin (RF-19)',
  })
  async registerCashDrop(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('shiftId', ParseUUIDPipe) shiftId: string,
    @Body() dto: RegisterCashDropDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.cashShift.registerCashDrop(
        actor,
        { ...dto, cashShiftId: shiftId },
        req.ip,
      ),
    );
  }

  @Post('cash-shifts/:shiftId/close-blind')
  @RequirePermission('treasury.cash_shifts', 'C')
  @ApiOperation({
    summary: 'Cerrar turno de caja con Arqueo Ciego por denominación e inmutabilidad posterior (RF-20 / CB-07)',
  })
  async closeShiftBlind(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('shiftId', ParseUUIDPipe) shiftId: string,
    @Body() dto: BlindCloseShiftDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.cashShift.closeShiftBlind(
        actor,
        { ...dto, cashShiftId: shiftId },
        req.ip,
      ),
    );
  }

  @Post('transfers/:paymentId/confirm')
  @RequirePermission('treasury.cash_shifts', 'A')
  @ApiOperation({ summary: 'Confirmar en tesorería recepción bancaria de transferencia POS (RF-18)' })
  async confirmTransfer(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.cashShift.confirmBankTransfer(actor, paymentId, req.ip),
    );
  }

  @Post('customer-receipts')
  @RequirePermission('accounting.ar_ap_expenses', 'C')
  @ApiOperation({
    summary: 'Registrar recaudo de cartera (manual o FIFO automático) o anticipo liberando cupo al instante (RF-21)',
  })
  async registerCustomerReceipt(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateCustomerReceiptDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.receipts.registerReceipt(actor, dto, req.ip),
    );
  }
}