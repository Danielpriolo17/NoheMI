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
import { Request } from 'express';
import { unwrapOrThrowHttp } from '../../../../shared/infra/http-result';
import { AuthenticatedUser } from '../../../security/domain/auth.types';
import {
  CurrentUser,
  RequirePermission,
} from '../../../security/infra/http/decorators/security.decorators';
import {
  KardexSerialsUseCase,
  ReorderSuggestionRow,
} from '../../application/kardex-serials.use-case';
import { ProcurementUseCase } from '../../application/procurement.use-case';
import { TransfersCountsUseCase } from '../../application/transfers-counts.use-case';
import {
  ApproveCycleCountDto,
  ConfirmTransferReceiptDto,
  CreatePurchaseOrderDto,
  CreateSupplierDto,
  DispatchTransferDto,
  OpenCycleCountDto,
  RegisterBlindReceiptDto,
  SetStockThresholdsDto,
  SubmitBlindCountDto,
} from './dto/inventory-operations.dto';

@ApiTags('Módulo 2 — Compras, Recepción Ciega, Kardex, Traslados y Conteos')
@ApiBearerAuth()
@Controller('inventory')
export class InventoryOperationsController {
  constructor(
    private readonly procurement: ProcurementUseCase,
    private readonly kardexSerials: KardexSerialsUseCase,
    private readonly transfersCounts: TransfersCountsUseCase,
  ) {}

  // --- RF-08: Proveedores, OC y Recepción Ciega ---

  @Post('suppliers')
  @RequirePermission('purchases.orders', 'C')
  @ApiOperation({ summary: 'Registrar proveedor (RF-08)' })
  async createSupplier(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateSupplierDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.procurement.createSupplier(actor, dto, req.ip),
    );
  }

  @Get('suppliers')
  @RequirePermission('purchases.orders', 'L')
  @ApiOperation({ summary: 'Listar proveedores activos' })
  listSuppliers() {
    return this.procurement.listSuppliers();
  }

  @Post('purchase-orders')
  @RequirePermission('purchases.orders', 'C')
  @ApiOperation({ summary: 'Crear Orden de Compra (OC) con conversión UM (RF-08)' })
  async createPurchaseOrder(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreatePurchaseOrderDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.procurement.createPurchaseOrder(actor, dto, req.ip),
    );
  }

  @Post('purchase-orders/:id/approve')
  @RequirePermission('purchases.orders', 'A')
  @ApiOperation({ summary: 'Aprobar Orden de Compra para habilitar recepción en bodega' })
  async approvePurchaseOrder(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.procurement.approvePurchaseOrder(actor, id, req.ip),
    );
  }

  @Get('purchase-orders/:id')
  @RequirePermission('purchases.orders', 'L')
  @ApiOperation({
    summary: 'Consultar OC (oculta cantidades y precios al bodeguero en modo Recepción Ciega)',
  })
  async getPurchaseOrder(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const result = await this.procurement.getPurchaseOrderView(actor, id);
    return unwrapOrThrowHttp(
      result as Parameters<typeof unwrapOrThrowHttp>[0],
    );
  }

  @Post('goods-receipts')
  @RequirePermission('inventory.receipts', 'C')
  @ApiOperation({
    summary: 'Registrar recepción ciega contra OC con prorrateo de flete, CPP, series y CxP (RF-08)',
  })
  async registerBlindReceipt(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: RegisterBlindReceiptDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.procurement.registerBlindReceipt(actor, dto, req.ip),
    );
  }

  @Post('goods-receipts/:id/approve')
  @RequirePermission('inventory.receipts', 'A')
  @ApiOperation({
    summary: 'Aprobación gerencial de recepción con discrepancias para impactar Kardex y CxP',
  })
  async approveReceipt(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.procurement.approveDiscrepantReceipt(actor, id, req.ip),
    );
  }

  // --- RF-09: Kardex Valorizado, Alertas de Stock y Series ---

  @Get('kardex/:productId')
  @RequirePermission('inventory.catalog', 'L')
  @ApiOperation({ summary: 'Consultar Kardex cronológico valorizado por SKU (RF-09)' })
  getKardex(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Query('warehouseId') warehouseId?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('limit') limitRaw?: string,
  ) {
    return this.kardexSerials.getKardex({
      productId,
      warehouseId,
      from,
      to,
      limit: limitRaw ? Number(limitRaw) : 100,
    });
  }

  @Get('reorder-suggestions')
  @RequirePermission('purchases.orders', 'L')
  @ApiOperation({ summary: 'Tablero de sugerencias de compra por quiebre de stock (RF-09)' })
  getReorderSuggestions(
    @Query('warehouseId') warehouseId?: string,
  ): Promise<ReorderSuggestionRow[]> {
    return this.kardexSerials.getReorderSuggestions(warehouseId);
  }

  @Put('stock-thresholds')
  @RequirePermission('inventory.catalog', 'E')
  @ApiOperation({ summary: 'Parametrizar stock mínimo y máximo por SKU y bodega (RF-09)' })
  async setThresholds(@Body() dto: SetStockThresholdsDto) {
    return unwrapOrThrowHttp(await this.kardexSerials.setStockThresholds(dto));
  }

  @Get('serials/:serialNumber')
  @RequirePermission('inventory.catalog', 'L')
  @ApiOperation({ summary: 'Certificado de trazabilidad por número de serie (RF-09)' })
  async traceSerial(@Param('serialNumber') serialNumber: string) {
    return unwrapOrThrowHttp(await this.kardexSerials.traceSerial(serialNumber));
  }

  // --- RF-10: Traslados En Tránsito ---

  @Post('transfers')
  @RequirePermission('inventory.transfers_counts', 'C')
  @ApiOperation({ summary: 'Despachar traslado de mercancía hacia bodega virtual En Tránsito (RF-10)' })
  async dispatchTransfer(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: DispatchTransferDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.transfersCounts.dispatchTransfer(actor, dto, req.ip),
    );
  }

  @Post('transfers/:id/confirm')
  @RequirePermission('inventory.transfers_counts', 'C')
  @ApiOperation({
    summary: 'Confirmar conteo físico de traslado en destino (retiene faltantes a investigación)',
  })
  async confirmTransfer(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ConfirmTransferReceiptDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.transfersCounts.confirmTransferReceipt(
        actor,
        id,
        dto.items,
        req.ip,
      ),
    );
  }

  @Get('transfers/overdue')
  @RequirePermission('inventory.transfers_counts', 'L')
  @ApiOperation({ summary: 'Alertas de traslados En Tránsito que superan el tiempo límite' })
  listOverdueTransfers(@Query('maxHours') maxHoursRaw?: string) {
    return this.transfersCounts.listOverdueTransfers(
      maxHoursRaw ? Number(maxHoursRaw) : 24,
    );
  }

  // --- RF-11: Toma Física (Conteos Cíclicos ABC Ciegos) y Ajustes ---

  @Post('cycle-counts')
  @RequirePermission('inventory.transfers_counts', 'C')
  @ApiOperation({ summary: 'Abrir conteo cíclico ABC congelando saldo teórico sin detener tienda (RF-11)' })
  async openCycleCount(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: OpenCycleCountDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.transfersCounts.openCycleCount(actor, dto, req.ip),
    );
  }

  @Post('cycle-counts/:id/submit')
  @RequirePermission('inventory.transfers_counts', 'C')
  @ApiOperation({
    summary: 'Registrar 1er conteo ciego o 2do reconteo automático si supera tolerancia (RF-11)',
  })
  async submitBlindCount(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SubmitBlindCountDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.transfersCounts.submitBlindCount(actor, id, dto, req.ip),
    );
  }

  @Post('cycle-counts/:id/approve')
  @RequirePermission('inventory.adjustments', 'A')
  @ApiOperation({
    summary: 'Aprobar ajustes del conteo cíclico, afectar Kardex, calcular IRA y desbloquear CB-02',
  })
  async approveCycleCount(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApproveCycleCountDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.transfersCounts.approveAndPostAdjustments(
        actor,
        id,
        dto.defaultReason,
        req.ip,
      ),
    );
  }
}