import { Injectable } from '@nestjs/common';
import { Decimal } from '../../../shared/domain/decimal';
import { DomainError, domainError } from '../../../shared/domain/domain-error';
import { err, ok, Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';

export interface ReorderSuggestionRow {
  productId: string;
  sku: string;
  productName: string;
  warehouseId: string;
  warehouseCode: string;
  availableQty: string;
  minStock: string;
  maxStock: string;
  suggestedOrderQty: string;
  salesBlocked: boolean;
}

@Injectable()
export class KardexSerialsUseCase {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Consulta cronológica de Kardex valorizado (RF-09).
   * Los campos `unitCost` y `totalCost` se enmascaran automáticamente para roles (*) vía interceptor.
   */
  async getKardex(params: {
    productId: string;
    warehouseId?: string;
    from?: string;
    to?: string;
    limit?: number;
  }) {
    const take = Math.min(Math.max(params.limit ?? 100, 1), 500);

    const movements = await this.prisma.kardexMovement.findMany({
      where: {
        productId: params.productId,
        ...(params.warehouseId ? { warehouseId: params.warehouseId } : {}),
        ...(params.from || params.to
          ? {
              createdAt: {
                ...(params.from ? { gte: new Date(params.from) } : {}),
                ...(params.to ? { lte: new Date(params.to) } : {}),
              },
            }
          : {}),
      },
      include: {
        warehouse: { select: { code: true, name: true } },
        user: { select: { username: true, fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take,
    });

    const balances = await this.prisma.inventoryBalance.findMany({
      where: {
        productId: params.productId,
        ...(params.warehouseId ? { warehouseId: params.warehouseId } : {}),
      },
      include: {
        warehouse: { select: { code: true, name: true } },
      },
    });

    return { balances, movements };
  }

  /**
   * Tablero de sugerencias de compra por quiebre de stock mínimo (RF-09).
   */
  async getReorderSuggestions(warehouseId?: string): Promise<ReorderSuggestionRow[]> {
    const rows = await this.prisma.$queryRaw<ReorderSuggestionRow[]>`
      SELECT
        ib."productId",
        p."sku",
        p."name" AS "productName",
        ib."warehouseId",
        w."code" AS "warehouseCode",
        ib."availableQty"::text AS "availableQty",
        ib."minStock"::text AS "minStock",
        ib."maxStock"::text AS "maxStock",
        GREATEST(ib."maxStock" - ib."availableQty", 0)::text AS "suggestedOrderQty",
        ib."salesBlocked"
      FROM "inventory_balances" ib
      INNER JOIN "products" p ON p."id" = ib."productId"
      INNER JOIN "warehouses" w ON w."id" = ib."warehouseId"
      WHERE ib."minStock" > 0
        AND ib."availableQty" <= ib."minStock"
        AND (${warehouseId ?? null}::uuid IS NULL OR ib."warehouseId" = ${warehouseId ?? null}::uuid)
      ORDER BY (ib."minStock" - ib."availableQty") DESC
      LIMIT 200
    `;

    return rows;
  }

  /**
   * Actualiza umbrales stock mínimo/máximo por SKU y bodega (RF-09).
   */
  async setStockThresholds(input: {
    productId: string;
    warehouseId: string;
    minStock: number;
    maxStock: number;
  }): Promise<Result<Record<string, unknown>, DomainError>> {
    if (input.maxStock > 0 && input.maxStock < input.minStock) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          'El stock máximo no puede ser menor al stock mínimo.',
          400,
        ),
      );
    }

    const updated = await this.prisma.inventoryBalance.upsert({
      where: {
        productId_warehouseId: {
          productId: input.productId,
          warehouseId: input.warehouseId,
        },
      },
      update: {
        minStock: new Decimal(input.minStock).toFixed(4),
        maxStock: new Decimal(input.maxStock).toFixed(4),
      },
      create: {
        productId: input.productId,
        warehouseId: input.warehouseId,
        minStock: new Decimal(input.minStock).toFixed(4),
        maxStock: new Decimal(input.maxStock).toFixed(4),
      },
    });

    return ok(updated as unknown as Record<string, unknown>);
  }

  /**
   * Certificado de trazabilidad completo de un número de serie (RF-09).
   */
  async traceSerial(
    serialNumber: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const serial = await this.prisma.productSerial.findUnique({
      where: { serialNumber: serialNumber.trim() },
      include: {
        product: {
          select: {
            id: true,
            sku: true,
            name: true,
            manufacturerRef: true,
            brand: { select: { name: true } },
          },
        },
      },
    });

    if (!serial) {
      return err(
        domainError(
          'NOT_FOUND',
          `Número de serie '${serialNumber}' no registrado en el sistema.`,
          404,
        ),
      );
    }

    const [receipt, invoice] = await Promise.all([
      serial.goodsReceiptId
        ? this.prisma.goodsReceipt.findUnique({
            where: { id: serial.goodsReceiptId },
            select: {
              id: true,
              receiptNumber: true,
              supplierInvoiceNum: true,
              createdAt: true,
              purchaseOrder: {
                select: {
                  orderNumber: true,
                  supplier: { select: { businessName: true, taxId: true } },
                },
              },
            },
          })
        : null,
      serial.invoiceId
        ? this.prisma.invoice.findUnique({
            where: { id: serial.invoiceId },
            select: {
              id: true,
              fullNumber: true,
              issuedAt: true,
              customer: { select: { taxId: true, fullName: true } },
            },
          })
        : null,
    ]);

    return ok({
      serialNumber: serial.serialNumber,
      status: serial.status,
      warrantyUntil: serial.warrantyUntil,
      product: serial.product,
      originPurchaseReceipt: receipt,
      saleInvoice: invoice,
    });
  }
}