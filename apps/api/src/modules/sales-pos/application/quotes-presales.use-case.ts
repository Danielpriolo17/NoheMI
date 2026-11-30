import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  AUDIT_LOGGER_PORT,
  AuditLoggerPort,
} from '../../../shared/application/ports';
import { Decimal } from '../../../shared/domain/decimal';
import { DomainError, domainError } from '../../../shared/domain/domain-error';
import { err, ok, Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { AuthenticatedUser } from '../../security/domain/auth.types';
import { CustomerPricingUseCase } from './customer-pricing.use-case';

export interface QuoteLineInput {
  productId: string;
  warehouseId: string;
  uomCode: string;
  quantity: number;
  discountPercent?: number;
}

export interface StoredQuoteLine {
  productId: string;
  sku: string;
  productName: string;
  warehouseId: string;
  uomCode: string;
  factorToBase: string;
  quantity: string;
  quantityInBase: string;
  unitPrice: string;
  discountPercent: string;
  taxRate: string;
  lineTotal: string;
}

@Injectable()
export class QuotesPresalesUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pricing: CustomerPricingUseCase,
    @Inject(AUDIT_LOGGER_PORT)
    private readonly auditLogger: AuditLoggerPort,
  ) {}

  async createQuoteOrPresale(
    actor: AuthenticatedUser,
    input: {
      customerId: string;
      projectName?: string;
      validDays: number;
      mode: 'COTIZACION' | 'PREVENTA';
      items: QuoteLineInput[];
    },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const customer = await this.prisma.customer.findUnique({
      where: { id: input.customerId },
    });
    if (!customer || !customer.isActive) {
      return err(domainError('NOT_FOUND', 'Cliente no encontrado o inactivo.', 404));
    }

    const liquidated = await this.liquidateLines(customer.priceListId, input.items);
    if (liquidated.isErr) return err(liquidated.error);

    const prefix = input.mode === 'PREVENTA' ? 'PRV' : 'COT';
    const quoteNumber = `${prefix}-${Date.now()}`;
    const validUntil = new Date();
    validUntil.setDate(validUntil.getDate() + Math.max(input.validDays, 1));

    const quote = await this.prisma.quote.create({
      data: {
        quoteNumber,
        customerId: customer.id,
        sellerId: actor.userId,
        projectName: input.projectName?.trim() ?? null,
        validUntil,
        status: input.mode === 'PREVENTA' ? 'PREVENTA' : 'VIGENTE',
        total: liquidated.value.grandTotal.toFixed(4),
        itemsJson: liquidated.value.lines as unknown as Prisma.InputJsonValue,
      },
      include: {
        customer: { select: { id: true, taxId: true, fullName: true, segment: true } },
      },
    });

    await this.auditLogger.log({
      userId: actor.userId,
      branchId: actor.branchId,
      ipAddress,
      module: 'SALES_POS',
      action: input.mode === 'PREVENTA' ? 'PRESALE_TICKET_CREATED' : 'QUOTE_CREATED',
      entityName: 'Quote',
      entityId: quote.id,
      afterData: {
        quoteNumber: quote.quoteNumber,
        status: quote.status,
        total: quote.total.toString(),
      },
    });

    return ok({
      ...quote,
      barcodeToken: quote.quoteNumber, // Escaneable en caja (RF-14a)
      subtotal: liquidated.value.subtotal.toFixed(4),
      taxTotal: liquidated.value.taxTotal.toFixed(4),
      grandTotal: liquidated.value.grandTotal.toFixed(4),
    });
  }

  /**
   * Recupera una cotización o preventa por su código de barras/número.
   * Si la cotización expiró, recalcula obligatoriamente con precios vigentes (RF-13).
   */
  async loadForPosCheckout(
    quoteNumber: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const quote = await this.prisma.quote.findUnique({
      where: { quoteNumber: quoteNumber.trim().toUpperCase() },
      include: {
        customer: {
          select: {
            id: true,
            taxId: true,
            fullName: true,
            segment: true,
            priceListId: true,
            isBlockedForOverdue: true,
          },
        },
      },
    });

    if (!quote) {
      return err(
        domainError('NOT_FOUND', `Cotización o preventa '${quoteNumber}' no encontrada.`, 404),
      );
    }

    if (quote.status === 'CONVERTIDA' || quote.status === 'CANCELADA') {
      return err(
        domainError(
          'CONFLICT',
          `El documento ${quote.quoteNumber} ya está en estado ${quote.status}.`,
          409,
        ),
      );
    }

    const storedLines = quote.itemsJson as unknown as StoredQuoteLine[];
    const isExpired = quote.validUntil < new Date();

    if (!isExpired) {
      return ok({
        quoteId: quote.id,
        quoteNumber: quote.quoteNumber,
        status: quote.status,
        sellerId: quote.sellerId,
        customer: quote.customer,
        recalculatedDueToExpiry: false,
        total: quote.total.toString(),
        items: storedLines,
      });
    }

    // Cotización vencida: recalcular precios vigentes obligatoriamente (RF-13)
    const recalculated = await this.liquidateLines(
      quote.customer.priceListId,
      storedLines.map((l) => ({
        productId: l.productId,
        warehouseId: l.warehouseId,
        uomCode: l.uomCode,
        quantity: Number(l.quantity),
        discountPercent: Number(l.discountPercent),
      })),
    );
    if (recalculated.isErr) return err(recalculated.error);

    await this.prisma.quote.update({
      where: { id: quote.id },
      data: {
        status: 'VENCIDA',
        total: recalculated.value.grandTotal.toFixed(4),
        itemsJson: recalculated.value.lines as unknown as Prisma.InputJsonValue,
      },
    });

    return ok({
      quoteId: quote.id,
      quoteNumber: quote.quoteNumber,
      status: 'VENCIDA_RECALCULADA',
      sellerId: quote.sellerId,
      customer: quote.customer,
      recalculatedDueToExpiry: true,
      total: recalculated.value.grandTotal.toFixed(4),
      items: recalculated.value.lines,
    });
  }

  private async liquidateLines(
    priceListId: string | null,
    items: QuoteLineInput[],
  ): Promise<
    Result<
      {
        lines: StoredQuoteLine[];
        subtotal: Decimal;
        taxTotal: Decimal;
        grandTotal: Decimal;
      },
      DomainError
    >
  > {
    const productIds = Array.from(new Set(items.map((i) => i.productId)));
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds }, isActive: true },
      include: {
        baseUom: true,
        taxRule: true,
        unitConversions: { include: { uom: true } },
      },
    });
    const prodMap = new Map(products.map((p) => [p.id, p]));

    const lines: StoredQuoteLine[] = [];
    let subtotal = new Decimal(0);
    let taxTotal = new Decimal(0);

    for (const item of items) {
      const product = prodMap.get(item.productId);
      if (!product) {
        return err(
          domainError('NOT_FOUND', `Producto ${item.productId} no encontrado o inactivo.`, 404),
        );
      }

      const uomCode = item.uomCode.trim().toUpperCase();
      let factor = new Decimal(1);
      let overridePrice: Decimal | null = null;

      if (uomCode !== product.baseUom.code) {
        const conv = product.unitConversions.find((c) => c.uom.code === uomCode);
        if (!conv || !conv.isSaleUnit) {
          return err(
            domainError(
              'VALIDATION_ERROR',
              `La unidad '${uomCode}' no está habilitada para venta en SKU ${product.sku}.`,
              400,
            ),
          );
        }
        factor = new Decimal(conv.factorToBase.toString());
        overridePrice = conv.overridePrice
          ? new Decimal(conv.overridePrice.toString())
          : null;
      }

      const qty = new Decimal(item.quantity);
      const qtyInBase = qty.times(factor);
      const resolved = await this.pricing.resolveEffectivePrice({
        customerPriceListId: priceListId,
        productId: product.id,
        baseSalePrice: new Decimal(product.baseSalePrice.toString()),
        factorToBase: factor,
        uomOverridePrice: overridePrice,
        quantityInBase: qtyInBase,
      });

      const discountPct = new Decimal(item.discountPercent ?? 0);
      const grossLine = qty.times(resolved.unitPriceInRequestedUom);
      const discountAmt = grossLine.times(discountPct).dividedBy(100);
      const netLine = grossLine.minus(discountAmt);
      const taxRate = product.taxRule.isRetention
        ? new Decimal(0)
        : new Decimal(product.taxRule.ratePercent.toString());
      const lineTax = netLine.times(taxRate).dividedBy(100);

      subtotal = subtotal.plus(netLine);
      taxTotal = taxTotal.plus(lineTax);

      lines.push({
        productId: product.id,
        sku: product.sku,
        productName: product.name,
        warehouseId: item.warehouseId,
        uomCode,
        factorToBase: factor.toFixed(6),
        quantity: qty.toFixed(4),
        quantityInBase: qtyInBase.toFixed(4),
        unitPrice: resolved.unitPriceInRequestedUom.toFixed(4),
        discountPercent: discountPct.toFixed(2),
        taxRate: taxRate.toFixed(4),
        lineTotal: netLine.plus(lineTax).toFixed(4),
      });
    }

    return ok({
      lines,
      subtotal,
      taxTotal,
      grandTotal: subtotal.plus(taxTotal),
    });
  }
}