import { Inject, Injectable } from '@nestjs/common';
import { KardexMovementType } from '@prisma/client';
import {
  AUDIT_LOGGER_PORT,
  AuditLoggerPort,
  TransactionClient,
} from '../../../shared/application/ports';
import { Decimal } from '../../../shared/domain/decimal';
import { DomainError, domainError } from '../../../shared/domain/domain-error';
import { err, ok, Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { AuthenticatedUser } from '../../security/domain/auth.types';
import { InventoryLedgerService } from './inventory-ledger.service';

export interface KitComponentDefinition {
  componentId: string;
  quantityInBase: number;
  priceWeightRatio: number; // La suma de todos los componentes debe ser exactamente 1.0
}

export interface KitExplosionLine {
  componentId: string;
  componentSku: string;
  quantityDeducted: Decimal;
  proratedSaleRevenue: Decimal;
  realUnitCost: Decimal;
  kardexMovementId: string;
}

@Injectable()
export class KitUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: InventoryLedgerService,
    @Inject(AUDIT_LOGGER_PORT)
    private readonly auditLogger: AuditLoggerPort,
  ) {}

  async configureKitComponents(
    actor: AuthenticatedUser,
    kitProductId: string,
    components: KitComponentDefinition[],
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    if (components.length < 2) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          'Un Kit o Combo debe contener al menos 2 SKUs componentes.',
          400,
        ),
      );
    }

    const kitProduct = await this.prisma.product.findUnique({
      where: { id: kitProductId },
    });
    if (!kitProduct || !kitProduct.isKit) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          'El producto indicado no existe o no tiene bandera isKit=true.',
          400,
        ),
      );
    }

    // Validar que no haya autorreferencia ni kits anidados recursivos
    const componentIds = components.map((c) => c.componentId);
    if (componentIds.includes(kitProductId)) {
      return err(
        domainError('VALIDATION_ERROR', 'Un kit no puede contenerse a sí mismo.', 400),
      );
    }

    const ratioSum = components.reduce(
      (acc, c) => acc.plus(new Decimal(c.priceWeightRatio)),
      new Decimal(0),
    );
    if (ratioSum.minus(1).abs().gt(new Decimal('0.0001'))) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          `La suma de priceWeightRatio para prorrateo debe ser exactamente 1.0000 (actual: ${ratioSum.toFixed(4)}).`,
          400,
        ),
      );
    }

    const dbComponents = await this.prisma.product.findMany({
      where: { id: { in: componentIds } },
      select: { id: true, isKit: true, sku: true },
    });

    if (dbComponents.length !== new Set(componentIds).size) {
      return err(
        domainError(
          'NOT_FOUND',
          'Uno o más SKUs componentes no existen o están duplicados.',
          404,
        ),
      );
    }

    const nestedKit = dbComponents.find((c) => c.isKit);
    if (nestedKit) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          `No se permiten kits anidados (${nestedKit.sku}).`,
          400,
        ),
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.productKitItem.deleteMany({ where: { kitProductId } });
      await tx.productKitItem.createMany({
        data: components.map((c) => ({
          kitProductId,
          componentId: c.componentId,
          quantityInBase: new Decimal(c.quantityInBase).toFixed(4),
          priceWeightRatio: new Decimal(c.priceWeightRatio).toFixed(6),
        })),
      });

      await this.auditLogger.log(
        {
          userId: actor.userId,
          branchId: actor.branchId,
          ipAddress,
          module: 'INVENTORY',
          action: 'KIT_COMPONENTS_CONFIGURED',
          entityName: 'Product',
          entityId: kitProductId,
          afterData: { components },
        },
        tx,
      );
    });

    const updated = await this.prisma.productKitItem.findMany({
      where: { kitProductId },
      include: {
        component: { select: { id: true, sku: true, name: true, baseSalePrice: true } },
      },
    });

    return ok({ kitProductId, components: updated });
  }

  /**
   * Calcula dinámicamente cuántos kits completos se pueden vender en una bodega
   * a partir del componente con menor stock disponible (RF-07).
   */
  async getDynamicAvailability(
    kitProductId: string,
    warehouseId: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const kit = await this.prisma.product.findUnique({
      where: { id: kitProductId },
      include: {
        kitComponents: {
          include: {
            component: {
              select: {
                id: true,
                sku: true,
                name: true,
                inventoryBalances: { where: { warehouseId } },
              },
            },
          },
        },
      },
    });

    if (!kit || !kit.isKit) {
      return err(domainError('NOT_FOUND', 'Kit no encontrado.', 404));
    }

    if (kit.kitComponents.length === 0) {
      return ok({
        kitProductId: kit.id,
        sku: kit.sku,
        warehouseId,
        availableKits: 0,
        bottleneckComponent: null,
        components: [],
      });
    }

    let minKits: number | null = null;
    let bottleneckSku: string | null = null;

    const breakdown = kit.kitComponents.map((item) => {
      const bal = item.component.inventoryBalances[0];
      const avail =
        bal && !bal.salesBlocked
          ? new Decimal(bal.availableQty.toString())
          : new Decimal(0);
      const req = new Decimal(item.quantityInBase.toString());
      const possibleKits = req.gt(0) ? avail.dividedBy(req).floor().toNumber() : 0;

      if (minKits === null || possibleKits < minKits) {
        minKits = possibleKits;
        bottleneckSku = item.component.sku;
      }

      return {
        componentId: item.componentId,
        sku: item.component.sku,
        name: item.component.name,
        requiredPerKit: req.toFixed(4),
        availableInWarehouse: avail.toFixed(4),
        maxKitsSupported: possibleKits,
        salesBlocked: bal?.salesBlocked ?? false,
      };
    });

    return ok({
      kitProductId: kit.id,
      sku: kit.sku,
      name: kit.name,
      warehouseId,
      availableKits: minKits ?? 0,
      bottleneckComponent: bottleneckSku,
      components: breakdown,
    });
  }

  /**
   * Explota un kit en sus componentes individuales dentro del Kardex al facturar (RF-07).
   * Invocado dentro de la transacción ACID del POS (Hito 3).
   */
  async explodeKitInTransaction(
    tx: TransactionClient,
    params: {
      kitProductId: string;
      warehouseId: string;
      kitsSold: Decimal;
      totalKitSaleRevenue: Decimal;
      documentType: string;
      documentId: string;
      documentNumber: string;
      userId: string;
      moveToCustody?: boolean;
    },
  ): Promise<Result<KitExplosionLine[], DomainError>> {
    const kitItems = await tx.productKitItem.findMany({
      where: { kitProductId: params.kitProductId },
      include: { component: { select: { id: true, sku: true } } },
    });

    if (kitItems.length === 0) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          'El kit no tiene componentes configurados para explotar en Kardex.',
          422,
        ),
      );
    }

    // Bloqueo preventivo ordenado de todos los componentes del kit (CB-04)
    await this.ledger.lockBalancesInOrder(
      tx,
      kitItems.map((ki) => ({
        productId: ki.componentId,
        warehouseId: params.warehouseId,
      })),
    );

    const exploded: KitExplosionLine[] = [];

    for (const item of kitItems) {
      const qtyToDeduct = new Decimal(item.quantityInBase.toString()).times(
        params.kitsSold,
      );
      const ratio = new Decimal(item.priceWeightRatio.toString());
      const proratedRevenue = params.totalKitSaleRevenue.times(ratio);

      const exitRes = await this.ledger.applyExit(tx, {
        productId: item.componentId,
        warehouseId: params.warehouseId,
        quantityInBase: qtyToDeduct,
        movementType: params.moveToCustody
          ? KardexMovementType.VENTA_CUSTODIA_RESERVA
          : KardexMovementType.KIT_EXPLOSION_SALIDA,
        documentType: params.documentType,
        documentId: params.documentId,
        documentNumber: params.documentNumber,
        userId: params.userId,
        moveToCustody: params.moveToCustody,
        notes: `Explosión de Kit (${params.kitsSold.toFixed(2)} uds)`,
      });

      if (exitRes.isErr) {
        return err(exitRes.error);
      }

      exploded.push({
        componentId: item.componentId,
        componentSku: item.component.sku,
        quantityDeducted: qtyToDeduct,
        proratedSaleRevenue: proratedRevenue,
        realUnitCost: exitRes.value.unitCostApplied,
        kardexMovementId: exitRes.value.kardexMovementId,
      });
    }

    return ok(exploded);
  }
}