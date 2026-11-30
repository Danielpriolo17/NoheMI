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

export interface CreateProductInput {
  sku: string;
  manufacturerRef?: string;
  name: string;
  description?: string;
  categoryId: string;
  brandId?: string;
  baseUomCode: string;
  taxRuleCode: string;
  specs?: Record<string, unknown>;
  weightKg?: number;
  volumeM3?: number;
  baseSalePrice: number;
  minMarginPercent?: number;
  isKit?: boolean;
  requiresSerial?: boolean;
  isCuttable?: boolean;
  isWeighable?: boolean;
  barcodes?: Array<{ barcode: string; isPrimary?: boolean }>;
  unitConversions?: Array<{
    uomCode: string;
    factorToBase: number;
    isPurchaseUnit?: boolean;
    isSaleUnit?: boolean;
    overridePrice?: number;
    barcode?: string;
  }>;
}

export interface FastSearchRow {
  id: string;
  sku: string;
  manufacturerRef: string | null;
  name: string;
  baseSalePrice: string;
  isKit: boolean;
  requiresSerial: boolean;
  isCuttable: boolean;
  isWeighable: boolean;
  baseUomCode: string;
  taxRatePercent: string;
  matchedBarcode: string | null;
  availableQty: string;
  custodyQty: string;
  averageCost: string;
  salesBlocked: boolean;
}

@Injectable()
export class CatalogUseCase {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(AUDIT_LOGGER_PORT)
    private readonly auditLogger: AuditLoggerPort,
  ) {}

  async createCategory(
    actor: AuthenticatedUser,
    input: {
      code: string;
      name: string;
      parentId?: string;
      maxShrinkagePercent: number;
      minMarginPercent: number;
    },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const code = input.code.trim().toUpperCase();
    const exists = await this.prisma.category.findUnique({ where: { code } });
    if (exists) {
      return err(
        domainError('CONFLICT', `La categoría ${code} ya existe.`, 409),
      );
    }

    const category = await this.prisma.category.create({
      data: {
        code,
        name: input.name.trim(),
        parentId: input.parentId ?? null,
        maxShrinkagePercent: input.maxShrinkagePercent,
        minMarginPercent: input.minMarginPercent,
      },
    });

    await this.auditLogger.log({
      userId: actor.userId,
      branchId: actor.branchId,
      ipAddress,
      module: 'INVENTORY',
      action: 'CATEGORY_CREATED',
      entityName: 'Category',
      entityId: category.id,
      afterData: {
        code: category.code,
        maxShrinkagePercent: category.maxShrinkagePercent.toString(),
        minMarginPercent: category.minMarginPercent.toString(),
      },
    });

    return ok(category as unknown as Record<string, unknown>);
  }

  async listCategories() {
    return this.prisma.category.findMany({
      orderBy: { name: 'asc' },
    });
  }

  async createBrand(actor: AuthenticatedUser, name: string, ipAddress?: string) {
    const clean = name.trim();
    const exists = await this.prisma.brand.findUnique({ where: { name: clean } });
    if (exists) {
      return err(domainError('CONFLICT', `La marca ${clean} ya existe.`, 409));
    }

    const brand = await this.prisma.brand.create({ data: { name: clean } });
    await this.auditLogger.log({
      userId: actor.userId,
      branchId: actor.branchId,
      ipAddress,
      module: 'INVENTORY',
      action: 'BRAND_CREATED',
      entityName: 'Brand',
      entityId: brand.id,
      afterData: { name: brand.name },
    });
    return ok(brand);
  }

  async listUnitsOfMeasure() {
    return this.prisma.unitOfMeasure.findMany({ orderBy: { code: 'asc' } });
  }

  async createProduct(
    actor: AuthenticatedUser,
    input: CreateProductInput,
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const sku = input.sku.trim().toUpperCase();
    const [existingSku, category, baseUom, taxRule] = await Promise.all([
      this.prisma.product.findUnique({ where: { sku } }),
      this.prisma.category.findUnique({ where: { id: input.categoryId } }),
      this.prisma.unitOfMeasure.findUnique({
        where: { code: input.baseUomCode.trim().toUpperCase() },
      }),
      this.prisma.taxRule.findUnique({
        where: { code: input.taxRuleCode.trim().toUpperCase() },
      }),
    ]);

    if (existingSku) {
      return err(domainError('CONFLICT', `El SKU ${sku} ya está registrado.`, 409));
    }
    if (!category) {
      return err(domainError('NOT_FOUND', 'Categoría no encontrada.', 404));
    }
    if (!baseUom) {
      return err(
        domainError(
          'NOT_FOUND',
          `Unidad de medida base '${input.baseUomCode}' no encontrada.`,
          404,
        ),
      );
    }
    if (!taxRule) {
      return err(
        domainError(
          'NOT_FOUND',
          `Regla tributaria '${input.taxRuleCode}' no encontrada.`,
          404,
        ),
      );
    }

    // Validar unicidad previa de todos los códigos de barras a registrar
    const allBarcodes: string[] = [];
    for (const b of input.barcodes ?? []) {
      allBarcodes.push(b.barcode.trim());
    }
    for (const conv of input.unitConversions ?? []) {
      if (conv.barcode) allBarcodes.push(conv.barcode.trim());
    }

    if (allBarcodes.length > 0) {
      const uniqueSet = new Set(allBarcodes);
      if (uniqueSet.size !== allBarcodes.length) {
        return err(
          domainError(
            'VALIDATION_ERROR',
            'Existen códigos de barras duplicados dentro de la misma solicitud.',
            400,
          ),
        );
      }

      const existingBarcodes = await this.prisma.productBarcode.findMany({
        where: { barcode: { in: allBarcodes } },
        select: { barcode: true },
      });
      if (existingBarcodes.length > 0) {
        return err(
          domainError(
            'CONFLICT',
            `Código(s) de barras ya asignados a otro producto: ${existingBarcodes
              .map((b) => b.barcode)
              .join(', ')}`,
            409,
          ),
        );
      }
    }

    // Resolver UMs de conversión antes de abrir la transacción
    const resolvedConversions: Array<{
      uomId: string;
      factorToBase: Decimal;
      isPurchaseUnit: boolean;
      isSaleUnit: boolean;
      overridePrice: string | null;
      barcode?: string;
    }> = [];

    for (const conv of input.unitConversions ?? []) {
      const uom = await this.prisma.unitOfMeasure.findUnique({
        where: { code: conv.uomCode.trim().toUpperCase() },
      });
      if (!uom) {
        return err(
          domainError(
            'NOT_FOUND',
            `Unidad de medida '${conv.uomCode}' en conversión no existe.`,
            404,
          ),
        );
      }
      if (conv.factorToBase <= 0) {
        return err(
          domainError(
            'VALIDATION_ERROR',
            `El factor de conversión para ${conv.uomCode} debe ser mayor a 0.`,
            400,
          ),
        );
      }
      resolvedConversions.push({
        uomId: uom.id,
        factorToBase: new Decimal(conv.factorToBase),
        isPurchaseUnit: conv.isPurchaseUnit ?? false,
        isSaleUnit: conv.isSaleUnit ?? true,
        overridePrice:
          conv.overridePrice !== undefined
            ? new Decimal(conv.overridePrice).toFixed(4)
            : null,
        barcode: conv.barcode?.trim(),
      });
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          sku,
          manufacturerRef: input.manufacturerRef?.trim() ?? null,
          name: input.name.trim(),
          description: input.description?.trim() ?? null,
          categoryId: category.id,
          brandId: input.brandId ?? null,
          baseUomId: baseUom.id,
          taxRuleId: taxRule.id,
          specs: input.specs
            ? (input.specs as Prisma.InputJsonValue)
            : Prisma.JsonNull,
          weightKg: input.weightKg ?? 0,
          volumeM3: input.volumeM3 ?? 0,
          baseSalePrice: new Decimal(input.baseSalePrice).toFixed(4),
          minMarginPercent: input.minMarginPercent ?? null,
          isKit: input.isKit ?? false,
          requiresSerial: input.requiresSerial ?? false,
          isCuttable: input.isCuttable ?? false,
          isWeighable: input.isWeighable ?? false,
        },
      });

      for (const b of input.barcodes ?? []) {
        await tx.productBarcode.create({
          data: {
            productId: product.id,
            barcode: b.barcode.trim(),
            isPrimary: b.isPrimary ?? false,
          },
        });
      }

      for (const conv of resolvedConversions) {
        const createdConv = await tx.productUnitConversion.create({
          data: {
            productId: product.id,
            uomId: conv.uomId,
            factorToBase: conv.factorToBase.toFixed(6),
            isPurchaseUnit: conv.isPurchaseUnit,
            isSaleUnit: conv.isSaleUnit,
            overridePrice: conv.overridePrice,
          },
        });

        if (conv.barcode) {
          await tx.productBarcode.create({
            data: {
              productId: product.id,
              unitConversionId: createdConv.id,
              barcode: conv.barcode,
              isPrimary: false,
            },
          });
        }
      }

      await this.auditLogger.log(
        {
          userId: actor.userId,
          branchId: actor.branchId,
          ipAddress,
          module: 'INVENTORY',
          action: 'PRODUCT_CREATED',
          entityName: 'Product',
          entityId: product.id,
          afterData: {
            sku: product.sku,
            name: product.name,
            baseSalePrice: product.baseSalePrice.toString(),
            isKit: product.isKit,
          },
        },
        tx,
      );

      return tx.product.findUniqueOrThrow({
        where: { id: product.id },
        include: {
          category: { select: { id: true, code: true, name: true } },
          brand: { select: { id: true, name: true } },
          baseUom: true,
          taxRule: { select: { code: true, name: true, ratePercent: true } },
          barcodes: true,
          unitConversions: { include: { uom: true } },
        },
      });
    });

    return ok(created as unknown as Record<string, unknown>);
  }

  async linkRelation(
    actor: AuthenticatedUser,
    input: {
      sourceProductId: string;
      targetProductId: string;
      relationType: 'SUBSTITUTE' | 'COMPLEMENTARY';
    },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    if (input.sourceProductId === input.targetProductId) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          'Un producto no puede relacionarse consigo mismo.',
          400,
        ),
      );
    }

    const relation = await this.prisma.productRelation.upsert({
      where: {
        sourceProductId_targetProductId_relationType: {
          sourceProductId: input.sourceProductId,
          targetProductId: input.targetProductId,
          relationType: input.relationType,
        },
      },
      update: {},
      create: input,
    });

    await this.auditLogger.log({
      userId: actor.userId,
      branchId: actor.branchId,
      ipAddress,
      module: 'INVENTORY',
      action: 'PRODUCT_RELATION_LINKED',
      entityName: 'ProductRelation',
      entityId: `${input.sourceProductId}:${input.targetProductId}`,
      afterData: input,
    });

    return ok(relation as unknown as Record<string, unknown>);
  }

  async assignLocation(
    actor: AuthenticatedUser,
    input: { productId: string; locationId: string; isPrimary: boolean },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const link = await this.prisma.productWarehouseLocation.upsert({
      where: {
        productId_locationId: {
          productId: input.productId,
          locationId: input.locationId,
        },
      },
      update: { isPrimary: input.isPrimary },
      create: input,
    });

    await this.auditLogger.log({
      userId: actor.userId,
      branchId: actor.branchId,
      ipAddress,
      module: 'INVENTORY',
      action: 'PRODUCT_LOCATION_ASSIGNED',
      entityName: 'ProductWarehouseLocation',
      entityId: `${input.productId}:${input.locationId}`,
      afterData: input,
    });

    return ok(link as unknown as Record<string, unknown>);
  }

  /**
   * Búsqueda instantánea < 300ms sobre >50.000 SKUs (RNF-01, RF-05).
   * Prioriza match exacto por código de barras/SKU y usa pg_trgm (ILIKE indexado) para texto.
   * Nota: SensitiveMaskingInterceptor remueve `averageCost` automáticamente para roles con (*).
   */
  async fastSearch(params: {
    query: string;
    warehouseId?: string;
    limit?: number;
  }) {
    const q = params.query.trim();
    const take = Math.min(Math.max(params.limit ?? 25, 1), 100);
    const likePattern = `%${q}%`;

    const rows = await this.prisma.$queryRaw<FastSearchRow[]>`
      SELECT
        p."id",
        p."sku",
        p."manufacturerRef",
        p."name",
        p."baseSalePrice"::text AS "baseSalePrice",
        p."isKit",
        p."requiresSerial",
        p."isCuttable",
        p."isWeighable",
        u."code" AS "baseUomCode",
        t."ratePercent"::text AS "taxRatePercent",
        pb."barcode" AS "matchedBarcode",
        COALESCE(ib."availableQty", 0)::text AS "availableQty",
        COALESCE(ib."custodyQty", 0)::text AS "custodyQty",
        COALESCE(ib."averageCost", 0)::text AS "averageCost",
        COALESCE(ib."salesBlocked", false) AS "salesBlocked"
      FROM "products" p
      INNER JOIN "units_of_measure" u ON u."id" = p."baseUomId"
      INNER JOIN "tax_rules" t ON t."id" = p."taxRuleId"
      LEFT JOIN "product_barcodes" pb
        ON pb."productId" = p."id" AND pb."barcode" = ${q}
      LEFT JOIN "inventory_balances" ib
        ON ib."productId" = p."id"
        AND (${params.warehouseId ?? null}::uuid IS NOT NULL AND ib."warehouseId" = ${params.warehouseId ?? null}::uuid)
      WHERE p."isActive" = true
        AND (
          pb."barcode" IS NOT NULL
          OR p."sku" ILIKE ${likePattern}
          OR p."name" ILIKE ${likePattern}
          OR p."manufacturerRef" ILIKE ${likePattern}
        )
      ORDER BY
        CASE
          WHEN pb."barcode" IS NOT NULL THEN 0
          WHEN UPPER(p."sku") = UPPER(${q}) THEN 1
          ELSE 2
        END,
        p."name" ASC
      LIMIT ${take}
    `;

    return rows;
  }

  async getProductDetail(productId: string) {
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: {
        category: true,
        brand: true,
        baseUom: true,
        taxRule: true,
        barcodes: { include: { unitConversion: { include: { uom: true } } } },
        unitConversions: { include: { uom: true } },
        locations: {
          include: {
            location: {
              include: { warehouse: { select: { id: true, code: true, name: true } } },
            },
          },
        },
        substitutes: {
          include: {
            target: { select: { id: true, sku: true, name: true, baseSalePrice: true } },
          },
        },
        inventoryBalances: {
          include: { warehouse: { select: { id: true, code: true, name: true } } },
        },
        kitComponents: {
          include: {
            component: {
              select: { id: true, sku: true, name: true, baseSalePrice: true },
            },
          },
        },
      },
    });

    if (!product) {
      return err(domainError('NOT_FOUND', 'Producto no encontrado.', 404));
    }
    return ok(product);
  }
}