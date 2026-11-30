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

export interface LockedBalanceRow {
  id: string;
  productId: string;
  warehouseId: string;
  physicalQty: string;
  availableQty: string;
  custodyQty: string;
  inTransitQty: string;
  averageCost: string;
  minStock: string;
  maxStock: string;
  salesBlocked: boolean;
}

export interface StockEntryCommand {
  productId: string;
  warehouseId: string;
  quantityInBase: Decimal;
  unitCost: Decimal;
  movementType: KardexMovementType;
  documentType: string;
  documentId: string;
  documentNumber: string;
  userId: string;
  recalculateCpp: boolean;
  notes?: string;
}

export interface StockExitCommand {
  productId: string;
  warehouseId: string;
  quantityInBase: Decimal;
  movementType: KardexMovementType;
  documentType: string;
  documentId: string;
  documentNumber: string;
  userId: string;
  moveToCustody?: boolean; // true en ventas con entrega parcial (RF-15)
  fromCustody?: boolean;   // true al entregar vale parcial o cancelar custodia
  allowWhenSalesBlocked?: boolean; // true para ajustes/mermas/conteos
  notes?: string;
}

export interface LedgerMutationResult {
  balanceId: string;
  productId: string;
  warehouseId: string;
  previousAvailableQty: Decimal;
  newAvailableQty: Decimal;
  newPhysicalQty: Decimal;
  newCustodyQty: Decimal;
  unitCostApplied: Decimal;
  newAverageCost: Decimal;
  kardexMovementId: string;
  stockAlert: 'LOW_STOCK' | 'OVER_STOCK' | null;
}

@Injectable()
export class InventoryLedgerService {
  constructor(
    @Inject(AUDIT_LOGGER_PORT)
    private readonly auditLogger: AuditLoggerPort,
  ) {}

  /**
   * Garantiza que el registro de balance exista y adquiere bloqueo pesimista FOR UPDATE.
   * Para operaciones multi-SKU (ventas/kits), siempre llamar primero a lockBalancesInOrder().
   */
  async lockBalancesInOrder(
    tx: TransactionClient,
    pairs: Array<{ productId: string; warehouseId: string }>,
  ): Promise<Map<string, LockedBalanceRow>> {
    // Ordenamiento determinista para evitar deadlocks en concurrencia (CB-04)
    const uniqueMap = new Map<string, { productId: string; warehouseId: string }>();
    for (const p of pairs) {
      uniqueMap.set(`${p.productId}:${p.warehouseId}`, p);
    }

    const sorted = Array.from(uniqueMap.values()).sort((a, b) => {
      const prodCmp = a.productId.localeCompare(b.productId);
      return prodCmp !== 0 ? prodCmp : a.warehouseId.localeCompare(b.warehouseId);
    });

    const locked = new Map<string, LockedBalanceRow>();

    for (const pair of sorted) {
      // Crea el balance con saldo 0 si aún no existe (idempotente)
      await tx.$executeRaw`
        INSERT INTO "inventory_balances" ("id", "productId", "warehouseId", "updatedAt")
        VALUES (gen_random_uuid(), ${pair.productId}::uuid, ${pair.warehouseId}::uuid, NOW())
        ON CONFLICT ("productId", "warehouseId") DO NOTHING
      `;

      const rows = await tx.$queryRaw<LockedBalanceRow[]>`
        SELECT
          "id",
          "productId",
          "warehouseId",
          "physicalQty"::text AS "physicalQty",
          "availableQty"::text AS "availableQty",
          "custodyQty"::text AS "custodyQty",
          "inTransitQty"::text AS "inTransitQty",
          "averageCost"::text AS "averageCost",
          "minStock"::text AS "minStock",
          "maxStock"::text AS "maxStock",
          "salesBlocked"
        FROM "inventory_balances"
        WHERE "productId" = ${pair.productId}::uuid
          AND "warehouseId" = ${pair.warehouseId}::uuid
        FOR UPDATE
      `;

      if (rows[0]) {
        locked.set(`${pair.productId}:${pair.warehouseId}`, rows[0]);
      }
    }

    return locked;
  }

  /**
   * Registra una entrada a inventario disponible y recalcula CPP si corresponde (RF-08, RF-09).
   */
  async applyEntry(
    tx: TransactionClient,
    cmd: StockEntryCommand,
  ): Promise<Result<LedgerMutationResult, DomainError>> {
    if (cmd.quantityInBase.lte(0)) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          'La cantidad de entrada al Kardex debe ser mayor a cero.',
          400,
        ),
      );
    }

    if (cmd.unitCost.isNegative()) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          'El costo unitario de entrada no puede ser negativo.',
          400,
        ),
      );
    }

    const lockedMap = await this.lockBalancesInOrder(tx, [
      { productId: cmd.productId, warehouseId: cmd.warehouseId },
    ]);
    const balance = lockedMap.get(`${cmd.productId}:${cmd.warehouseId}`);
    if (!balance) {
      return err(
        domainError('NOT_FOUND', 'No se pudo inicializar el saldo de inventario.', 404),
      );
    }

    const prevPhysical = new Decimal(balance.physicalQty);
    const prevAvailable = new Decimal(balance.availableQty);
    const prevCustody = new Decimal(balance.custodyQty);
    const prevAvgCost = new Decimal(balance.averageCost);

    const newAvailable = prevAvailable.plus(cmd.quantityInBase);
    const newPhysical = prevPhysical.plus(cmd.quantityInBase);

    // Fórmula de Costo Promedio Ponderado (CPP) sobre existencia física valorizada
    let newAvgCost = prevAvgCost;
    if (cmd.recalculateCpp) {
      const currentValuation = prevPhysical.times(prevAvgCost);
      const entryValuation = cmd.quantityInBase.times(cmd.unitCost);
      newAvgCost = newPhysical.gt(0)
        ? currentValuation.plus(entryValuation).dividedBy(newPhysical)
        : cmd.unitCost;
    }

    const unitCostApplied = cmd.recalculateCpp ? cmd.unitCost : prevAvgCost;
    const totalCost = cmd.quantityInBase.times(unitCostApplied);

    await tx.inventoryBalance.update({
      where: { id: balance.id },
      data: {
        physicalQty: newPhysical.toFixed(4),
        availableQty: newAvailable.toFixed(4),
        averageCost: newAvgCost.toFixed(4),
      },
    });

    const kardex = await tx.kardexMovement.create({
      data: {
        productId: cmd.productId,
        warehouseId: cmd.warehouseId,
        movementType: cmd.movementType,
        quantityDelta: cmd.quantityInBase.toFixed(4),
        previousQty: prevAvailable.toFixed(4),
        newQty: newAvailable.toFixed(4),
        unitCost: unitCostApplied.toFixed(4),
        totalCost: totalCost.toFixed(4),
        documentType: cmd.documentType,
        documentId: cmd.documentId,
        documentNumber: cmd.documentNumber,
        userId: cmd.userId,
        notes: cmd.notes ?? null,
      },
    });

    const stockAlert = await this.evaluateStockThresholds(
      tx,
      balance,
      newAvailable,
    );

    return ok({
      balanceId: balance.id,
      productId: cmd.productId,
      warehouseId: cmd.warehouseId,
      previousAvailableQty: prevAvailable,
      newAvailableQty: newAvailable,
      newPhysicalQty: newPhysical,
      newCustodyQty: prevCustody,
      unitCostApplied,
      newAverageCost: newAvgCost,
      kardexMovementId: kardex.id,
      stockAlert,
    });
  }

  /**
   * Registra una salida de inventario respetando estrictamente CB-02 (no negativos)
   * y el modelo tridimensional (físico = disponible + custodia).
   */
  async applyExit(
    tx: TransactionClient,
    cmd: StockExitCommand,
  ): Promise<Result<LedgerMutationResult, DomainError>> {
    if (cmd.quantityInBase.lte(0)) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          'La cantidad de salida debe ser estrictamente positiva.',
          400,
        ),
      );
    }

    const lockedMap = await this.lockBalancesInOrder(tx, [
      { productId: cmd.productId, warehouseId: cmd.warehouseId },
    ]);
    const balance = lockedMap.get(`${cmd.productId}:${cmd.warehouseId}`);
    if (!balance) {
      return err(
        domainError('NOT_FOUND', 'Saldo de inventario no encontrado.', 404),
      );
    }

    if (balance.salesBlocked && !cmd.allowWhenSalesBlocked) {
      return err(
        domainError(
          'SKU_SALES_BLOCKED',
          'Artículo bloqueado temporalmente por reporte de stock fantasma (CB-02). Requiere conteo cíclico.',
          409,
          { productId: cmd.productId, warehouseId: cmd.warehouseId },
        ),
      );
    }

    const prevPhysical = new Decimal(balance.physicalQty);
    const prevAvailable = new Decimal(balance.availableQty);
    const prevCustody = new Decimal(balance.custodyQty);
    const avgCost = new Decimal(balance.averageCost);

    let newPhysical = prevPhysical;
    let newAvailable = prevAvailable;
    let newCustody = prevCustody;
    let previousTrackQty = prevAvailable;
    let newTrackQty = prevAvailable;
    let deltaSign = cmd.quantityInBase.negated();

    if (cmd.moveToCustody) {
      // Facturación con entrega parcial: sale de disponible, pasa a custodia (físico sigue en patio)
      if (prevAvailable.lt(cmd.quantityInBase)) {
        return err(
          domainError(
            'INSUFFICIENT_STOCK',
            `Stock disponible insuficiente. Disponible actual: ${prevAvailable.toFixed(4)}.`,
            409,
            {
              productId: cmd.productId,
              warehouseId: cmd.warehouseId,
              availableQty: prevAvailable.toFixed(4),
              requestedQty: cmd.quantityInBase.toFixed(4),
            },
          ),
        );
      }
      newAvailable = prevAvailable.minus(cmd.quantityInBase);
      newCustody = prevCustody.plus(cmd.quantityInBase);
      newTrackQty = newAvailable;
    } else if (cmd.fromCustody) {
      // Retiro físico de material en custodia o cancelación de custodia (CB-06)
      if (prevCustody.lt(cmd.quantityInBase)) {
        return err(
          domainError(
            'INSUFFICIENT_STOCK',
            `Saldo en custodia insuficiente. Custodia actual: ${prevCustody.toFixed(4)}.`,
            409,
            {
              productId: cmd.productId,
              custodyQty: prevCustody.toFixed(4),
              requestedQty: cmd.quantityInBase.toFixed(4),
            },
          ),
        );
      }
      previousTrackQty = prevCustody;
      newCustody = prevCustody.minus(cmd.quantityInBase);
      if (cmd.movementType === KardexMovementType.CANCELACION_CUSTODIA) {
        // CB-06: vuelve a disponible sin mover físico
        newAvailable = prevAvailable.plus(cmd.quantityInBase);
        deltaSign = cmd.quantityInBase;
      } else {
        // Retiro físico real del patio
        newPhysical = prevPhysical.minus(cmd.quantityInBase);
      }
      newTrackQty = newCustody;
    } else {
      // Salida estándar de disponible y físico
      if (prevAvailable.lt(cmd.quantityInBase)) {
        return err(
          domainError(
            'INSUFFICIENT_STOCK',
            `Stock disponible insuficiente (CB-02). Disponible actual: ${prevAvailable.toFixed(4)}.`,
            409,
            {
              productId: cmd.productId,
              warehouseId: cmd.warehouseId,
              availableQty: prevAvailable.toFixed(4),
              requestedQty: cmd.quantityInBase.toFixed(4),
            },
          ),
        );
      }
      newAvailable = prevAvailable.minus(cmd.quantityInBase);
      newPhysical = prevPhysical.minus(cmd.quantityInBase);
      newTrackQty = newAvailable;
    }

    await tx.inventoryBalance.update({
      where: { id: balance.id },
      data: {
        physicalQty: newPhysical.toFixed(4),
        availableQty: newAvailable.toFixed(4),
        custodyQty: newCustody.toFixed(4),
      },
    });

    const totalCost = cmd.quantityInBase.times(avgCost);

    const kardex = await tx.kardexMovement.create({
      data: {
        productId: cmd.productId,
        warehouseId: cmd.warehouseId,
        movementType: cmd.movementType,
        quantityDelta: deltaSign.toFixed(4),
        previousQty: previousTrackQty.toFixed(4),
        newQty: newTrackQty.toFixed(4),
        unitCost: avgCost.toFixed(4),
        totalCost: totalCost.toFixed(4),
        documentType: cmd.documentType,
        documentId: cmd.documentId,
        documentNumber: cmd.documentNumber,
        userId: cmd.userId,
        notes: cmd.notes ?? null,
      },
    });

    const stockAlert = await this.evaluateStockThresholds(
      tx,
      balance,
      newAvailable,
    );

    return ok({
      balanceId: balance.id,
      productId: cmd.productId,
      warehouseId: cmd.warehouseId,
      previousAvailableQty: prevAvailable,
      newAvailableQty: newAvailable,
      newPhysicalQty: newPhysical,
      newCustodyQty: newCustody,
      unitCostApplied: avgCost,
      newAverageCost: avgCost,
      kardexMovementId: kardex.id,
      stockAlert,
    });
  }

  private async evaluateStockThresholds(
    tx: TransactionClient,
    balance: LockedBalanceRow,
    newAvailable: Decimal,
  ): Promise<'LOW_STOCK' | 'OVER_STOCK' | null> {
    const minStock = new Decimal(balance.minStock);
    const maxStock = new Decimal(balance.maxStock);

    if (minStock.gt(0) && newAvailable.lte(minStock)) {
      await tx.outboxEvent.create({
        data: {
          eventType: 'INVENTORY_LOW_STOCK_ALERT',
          aggregateId: balance.productId,
          payload: {
            productId: balance.productId,
            warehouseId: balance.warehouseId,
            availableQty: newAvailable.toFixed(4),
            minStock: minStock.toFixed(4),
          },
        },
      });
      return 'LOW_STOCK';
    }

    if (maxStock.gt(0) && newAvailable.gt(maxStock)) {
      await tx.outboxEvent.create({
        data: {
          eventType: 'INVENTORY_OVER_STOCK_ALERT',
          aggregateId: balance.productId,
          payload: {
            productId: balance.productId,
            warehouseId: balance.warehouseId,
            availableQty: newAvailable.toFixed(4),
            maxStock: maxStock.toFixed(4),
          },
        },
      });
      return 'OVER_STOCK';
    }

    return null;
  }
}