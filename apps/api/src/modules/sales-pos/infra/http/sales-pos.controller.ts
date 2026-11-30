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
  CustomerCreditStatus,
  CustomerPricingUseCase,
} from '../../application/customer-pricing.use-case';
import { PosInvoicingUseCase } from '../../application/pos-invoicing.use-case';
import { QuotesPresalesUseCase } from '../../application/quotes-presales.use-case';
import {
  CreateCustomerDto,
  CreatePosInvoiceDto,
  CreatePriceListDto,
  CreateQuoteOrPresaleDto,
  LogCartItemRemovalDto,
  UpsertPriceListItemDto,
} from './dto/sales-pos.dto';

@ApiTags('Módulo 3 — Clientes, Precios, Cotizaciones y Facturación POS')
@ApiBearerAuth()
@Controller('sales-pos')
export class SalesPosController {
  constructor(
    private readonly customerPricing: CustomerPricingUseCase,
    private readonly quotesPresales: QuotesPresalesUseCase,
    private readonly posInvoicing: PosInvoicingUseCase,
  ) {}

  // --- RF-12: Listas de Precios y Clientes ---

  @Post('price-lists')
  @RequirePermission('inventory.costs', 'C')
  @ApiOperation({ summary: 'Crear lista de precios por segmento comercial (RF-12)' })
  async createPriceList(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreatePriceListDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.customerPricing.createPriceList(actor, dto, req.ip),
    );
  }

  @Put('price-lists/:priceListId/items')
  @RequirePermission('inventory.costs', 'E')
  @ApiOperation({ summary: 'Configurar precio por volumen y tope de descuento en lista (RF-12)' })
  async upsertPriceListItem(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('priceListId', ParseUUIDPipe) priceListId: string,
    @Body() dto: UpsertPriceListItemDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.customerPricing.upsertPriceListItem(
        actor,
        { ...dto, priceListId },
        req.ip,
      ),
    );
  }

  @Get('price-lists')
  @RequirePermission('sales.quotes', 'L')
  @ApiOperation({ summary: 'Listar listas de precios activas' })
  listPriceLists() {
    return this.customerPricing.listPriceLists();
  }

  @Post('customers')
  @RequirePermission('sales.quotes', 'C')
  @ApiOperation({ summary: 'Registrar cliente con segmento, cupo y autorizados a retirar (RF-12)' })
  async createCustomer(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateCustomerDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.customerPricing.createCustomer(actor, dto, req.ip),
    );
  }

  @Get('customers')
  @RequirePermission('sales.quotes', 'L')
  @ApiOperation({ summary: 'Buscar clientes por NIT/cédula o nombre' })
  searchCustomers(@Query('q') query = '') {
    return this.customerPricing.searchCustomers(query);
  }

  @Get('customers/:customerId/credit-status')
  @RequirePermission('accounting.ar_ap_expenses', 'L')
  @ApiOperation({ summary: 'Consultar estado en vivo de cupo de crédito y bloqueo por mora (RF-12, RF-23)' })
  async getCreditStatus(
    @Param('customerId', ParseUUIDPipe) customerId: string,
  ): Promise<CustomerCreditStatus> {
    return unwrapOrThrowHttp(
      await this.customerPricing.evaluateCreditStatus(customerId),
    );
  }

  // --- RF-13 y RF-14a: Cotizaciones y Preventas de Mostrador ---

  @Post('quotes')
  @RequirePermission('sales.quotes', 'C')
  @ApiOperation({ summary: 'Crear Cotización formal o Ticket de Preventa con código de barras (RF-13, RF-14a)' })
  async createQuoteOrPresale(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateQuoteOrPresaleDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.quotesPresales.createQuoteOrPresale(actor, dto, req.ip),
    );
  }

  @Get('quotes/lookup/:quoteNumber')
  @RequirePermission('sales.quotes', 'L')
  @ApiOperation({
    summary: 'Cargar cotización o ticket de preventa en caja (recalcula precios vigentes si expiró)',
  })
  async loadQuoteForPos(@Param('quoteNumber') quoteNumber: string) {
    return unwrapOrThrowHttp(
      await this.quotesPresales.loadForPosCheckout(quoteNumber),
    );
  }

  // --- RF-14: Facturación POS de Alta Velocidad + Antifraude CB-07 ---

  @Post('invoices')
  @RequirePermission('pos.invoicing', 'C')
  @ApiOperation({
    summary: 'Emitir Factura POS / Electrónica o Contingencia con bloqueo CB-04, margen CB-07, Kits, Custodia y QR de portería',
  })
  async createInvoice(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreatePosInvoiceDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.posInvoicing.createInvoice(actor, dto, req.ip),
    );
  }

  @Get('invoices/:invoiceId')
  @RequirePermission('pos.invoicing', 'L')
  @ApiOperation({ summary: 'Consultar detalle completo de factura (costos enmascarados según RBAC)' })
  async getInvoice(@Param('invoiceId', ParseUUIDPipe) invoiceId: string) {
    return unwrapOrThrowHttp(await this.posInvoicing.getInvoiceDetail(invoiceId));
  }

  @Post('cart-removals')
  @RequirePermission('pos.invoicing', 'C')
  @ApiOperation({
    summary: 'Registrar eliminación de ítem escaneado del carrito (dispara bandera roja CB-07 al superar umbral)',
  })
  async logCartRemoval(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: LogCartItemRemovalDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.posInvoicing.logCartItemRemoval(actor, dto, req.ip),
    );
  }
}