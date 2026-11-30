import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DispatchStatus } from '@prisma/client';
import { Request } from 'express';
import { unwrapOrThrowHttp } from '../../../../shared/infra/http-result';
import { AuthenticatedUser } from '../../../security/domain/auth.types';
import {
  CurrentUser,
  RequirePermission,
} from '../../../security/infra/http/decorators/security.decorators';
import { CustodyUseCase } from '../../application/custody.use-case';
import { DispatchGateUseCase } from '../../application/dispatch-gate.use-case';
import {
  OfflineContingencyUseCase,
  OfflineSyncItemResult,
} from '../../application/offline-contingency.use-case';
import { ReturnsCreditNotesUseCase } from '../../application/returns-credit-notes.use-case';
import {
  AssignRouteManifestDto,
  CreateCreditNoteDto,
  IssueCustodyVoucherDto,
  OfflineSyncBatchDto,
  ReportPhantomStockDto,
  ScanGatePassDto,
  UpdateDispatchStatusDto,
  VoidInvoiceDto,
} from './dto/sales-operations.dto';

@ApiTags('Módulo 3 — Custodia, Despachos/Portería, Notas Crédito y Offline')
@ApiBearerAuth()
@Controller('sales-pos')
export class SalesOperationsController {
  constructor(
    private readonly custody: CustodyUseCase,
    private readonly dispatchGate: DispatchGateUseCase,
    private readonly returnsCn: ReturnsCreditNotesUseCase,
    private readonly offlineSync: OfflineContingencyUseCase,
  ) {}

  // --- RF-15: Material en Custodia y Entregas Parciales ---

  @Post('invoices/:invoiceId/custody-vouchers')
  @RequirePermission('logistics.dispatch', 'C')
  @ApiOperation({
    summary: 'Emitir Vale de Retiro Parcial validando autorizados y rebajando custodia en Kardex (RF-15)',
  })
  async issueCustodyVoucher(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: string,
    @Body() dto: IssueCustodyVoucherDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.custody.issuePartialDeliveryVoucher(
        actor,
        { ...dto, invoiceId },
        req.ip,
      ),
    );
  }

  @Get('custody/pending')
  @RequirePermission('logistics.dispatch', 'L')
  @ApiOperation({
    summary: 'Estado de cuenta de material en custodia pendiente con alertas de antigüedad (RF-15)',
  })
  getPendingCustody(
    @Query('customerId') customerId?: string,
    @Query('maxStorageDays') maxStorageDaysRaw?: string,
  ) {
    return this.custody.getPendingCustodyReport({
      customerId,
      maxStorageDays: maxStorageDaysRaw ? Number(maxStorageDaysRaw) : 30,
    });
  }

  // --- RF-16, CB-02, CB-07: Despachos, Rutas, Portería QR Único y Stock Fantasma ---

  @Get('dispatches')
  @RequirePermission('logistics.dispatch', 'L')
  @ApiOperation({ summary: 'Listar órdenes de despacho filtrables por estado y zona (RF-16)' })
  listDispatches(
    @Query('status') status?: DispatchStatus,
    @Query('zone') zone?: string,
  ) {
    return this.dispatchGate.listDispatchOrders({ status, zone });
  }

  @Post('dispatches/assign-route')
  @RequirePermission('logistics.dispatch', 'E')
  @ApiOperation({
    summary: 'Agrupar órdenes en manifiesto de ruta validando capacidad en toneladas y m³ (RF-16)',
  })
  async assignRoute(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: AssignRouteManifestDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.dispatchGate.assignRouteAndVehicle(actor, dto, req.ip),
    );
  }

  @Put('dispatches/:dispatchOrderId/status')
  @RequirePermission('logistics.dispatch', 'E')
  @ApiOperation({
    summary: 'Actualizar estado de despacho y adjuntar prueba de entrega móvil (RF-16)',
  })
  async updateDispatchStatus(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('dispatchOrderId', ParseUUIDPipe) dispatchOrderId: string,
    @Body() dto: UpdateDispatchStatusDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.dispatchGate.updateDispatchStatus(
        actor,
        dispatchOrderId,
        dto,
        req.ip,
      ),
    );
  }

  @Post('gate/scan')
  @RequirePermission('logistics.dispatch', 'E')
  @ApiOperation({
    summary: 'Control de portería por escaneo único de QR (bloquea doble salida con alerta crítica CB-07)',
  })
  async scanGatePass(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: ScanGatePassDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.dispatchGate.scanGatePass(actor, dto.gatePassToken, req.ip),
    );
  }

  @Post('dispatches/phantom-stock')
  @RequirePermission('logistics.dispatch', 'E')
  @ApiOperation({
    summary: 'Reportar Stock Fantasma (CB-02): bloquea SKU, crea conteo urgente y sugiere sustitutos',
  })
  async reportPhantomStock(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: ReportPhantomStockDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.dispatchGate.reportPhantomStock(actor, dto, req.ip),
    );
  }

  // --- RF-17, CB-03, CB-06: Anulaciones y Notas Crédito ---

  @Post('invoices/:invoiceId/void')
  @RequirePermission('pos.invoicing', 'N')
  @ApiOperation({
    summary: 'Anulación controlada pre-transmisión con PIN de supervisor (CB-03)',
  })
  async voidInvoice(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: string,
    @Body() dto: VoidInvoiceDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.returnsCn.voidPreTransmissionInvoice(
        actor,
        {
          invoiceId,
          reason: dto.reason,
          supervisorOverrideToken: dto.supervisorOverrideToken,
        },
        req.ip,
      ),
    );
  }

  @Post('credit-notes')
  @RequirePermission('sales.returns', 'C')
  @ApiOperation({
    summary: 'Emitir Nota Crédito por devolución física o cancelación de custodia (RF-17, CB-03, CB-06)',
  })
  async issueCreditNote(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateCreditNoteDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.returnsCn.issueCreditNote(actor, dto, req.ip),
    );
  }

  // --- RNF-02 / CB-01: Cola Offline y Transmisión DIAN ---

  @Post('offline/sync-batch')
  @RequirePermission('pos.invoicing', 'C')
  @ApiOperation({
    summary: 'Sincronizar en orden FIFO un lote de facturas emitidas en modo contingencia offline (CB-01)',
  })
  syncOfflineBatch(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: OfflineSyncBatchDto,
    @Req() req: Request,
  ): Promise<{
    totalReceived: number;
    syncedCount: number;
    failedCount: number;
    results: OfflineSyncItemResult[];
  }> {
    return this.offlineSync.syncOfflineBatch(actor, dto.invoices, req.ip);
  }

  @Post('fiscal/transmit-pending')
  @RequirePermission('fiscal.sequences', 'E')
  @ApiOperation({
    summary: 'Transmitir en orden estricto facturas locales/contingencia hacia DIAN generando CUFE (CB-01)',
  })
  transmitPending(
    @CurrentUser() actor: AuthenticatedUser,
    @Query('branchId') branchId?: string,
    @Req() req?: Request,
  ) {
    return this.offlineSync.transmitPendingElectronicInvoices(
      actor,
      branchId,
      req?.ip,
    );
  }
}