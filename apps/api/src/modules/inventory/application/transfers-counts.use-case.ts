import { Inject, Injectable } from '@nestjs/common';
import {
  CycleCountStatus,
  FraudSeverity,
  KardexMovementType,
  TransferStatus,
} from '@prisma/client';
import {
  AUDIT_LOGGER_PORT,
  AuditLoggerPort,
  UNIT_OF_WORK_PORT,
  UnitOfWorkPort,
} from '../../../shared/application/ports';
import { Decimal } from '../../../shared/domain/decimal';
import { DomainError, domainError } from '../../../shared/domain/domain-error';
import { err, ok, Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { AuthenticatedUser } from '../../security/domain/auth.types';
import { InventoryLedgerService } from './inventory-ledger.service';

export type AdjustmentReasonCode =
  | 'MERMA'
  | 'ROTURA'
  | 'ROBO'
  | 'ERROR_DIGITACION';

@Injectable()
export class TransfersCountsUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: InventoryLedgerService,
    @Inject(UNIT_OF_WORK_PORT)
    private readonly uow: UnitOfWorkPort,
    @Inject(AUDIT_LOGGER_PORT)
    private readonly auditLogger: AuditLoggerPort,
  ) {}

  // ==========================================================================
  // RF-10: TRASLADOS ENTRE BODEGAS CON BODEGA VIRTUAL "EN TRÁNSITO"
  // ==========================================================================

  async dispatchTransfer(
    actor: AuthenticatedUser,
    input: {
      originWarehouseId: string;
      destWarehouseId: string;
      driverName?: string;
      vehiclePlate?: string;
      items: Array<{ productId: string; quantityInBase: number }>;
    },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    if (input.originWarehouseId === input.destWarehouseId) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          'La bodega origen y la bodega destino deben ser diferentes.',
          400,
        ),
      );
    }

    const [origin, dest] = await Promise.all([
      this.prisma.warehouse.findUnique({ where: { id: input.originWarehouseId } }),
      this.prisma.warehouse.findUnique({ where: { id: input.destWarehouseId } }),
    ]);

    if (!origin || !dest) {
      return err(domainError('NOT_FOUND', 'Bodega origen o destino no encontrada.', 404));
    }

    const transferNumber = `TRS-${Date.now()}`;

    return this.uow.runInTransaction<Result<Record<string, unknown>, DomainError>>(
      async (tx) => {
        const transfer = await tx.stockTransfer.create({
          data: {
            transferNumber,
            originWarehouseId: origin.id,
            destWarehouseId: dest.id,
            status: TransferStatus.EN_TRANSITO,
            driverName: input.driverName?.trim() ?? null,
            vehiclePlate: input.vehiclePlate?.trim().toUpperCase() ?? null,
            dispatchedBy: actor.userId,
          },
        });

        // Bloqueo preventivo ordenado sobre origen y destino (CB-04)
        const lockPairs = input.items.flatMap((i) => [
          { productId: i.productId, warehouseId: origin.id },
          { productId: i.productId, warehouseId: dest.id },
        ]);
        const locked = await this.ledger.lockBalancesInOrder(tx, lockPairs);

        for (const item of input.items) {
          const qty = new Decimal(item.quantityInBase);
          const exitRes = await this.ledger.applyExit(tx, {
            productId: item.productId,
            warehouseId: origin.id,
            quantityInBase: qty,
            movementType: KardexMovementType.TRASLADO_SALIDA,
            documentType: 'STOCK_TRANSFER',
            documentId: transfer.id,
            documentNumber: transferNumber,
            userId: actor.userId,
            notes: `Traslado hacia ${dest.code}`,
          });

          if (exitRes.isErr) {
            return err(exitRes.error);
          }

          // Colocar obligatoriamente en bodega virtual "En Tránsito" del destino (RF-10)
          const destBalance = locked.get(`${item.productId}:${dest.id}`)!;
          const nextInTransit = new Decimal(destBalance.inTransitQty).plus(qty);

          await tx.inventoryBalance.update({
            where: { id: destBalance.id },
            data: { inTransitQty: nextInTransit.toFixed(4) },
          });

          await tx.stockTransferItem.create({
            data: {
              transferId: transfer.id,
              productId: item.productId,
              sentQty: qty.toFixed(4),
            },
          });
        }

        await this.auditLogger.log(
          {
            userId: actor.userId,
            branchId: actor.branchId,
            ipAddress,
            module: 'INVENTORY',
            action: 'STOCK_TRANSFER_DISPATCHED',
            entityName: 'StockTransfer',
            entityId: transfer.id,
            afterData: {
              transferNumber,
              origin: origin.code,
              destination: dest.code,
              driverName: transfer.driverName,
              vehiclePlate: transfer.vehiclePlate,
            },
          },
          tx,
        );

        return ok({
          id: transfer.id,
          transferNumber,
          status: transfer.status,
          originWarehouse: origin.code,
          destWarehouse: dest.code,
        });
      },
    );
  }

  async confirmTransferReceipt(
    actor: AuthenticatedUser,
    transferId: string,
    receivedItems: Array<{ productId: string; receivedQtyInBase: number }>,
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const transfer = await this.prisma.stockTransfer.findUnique({
      where: { id: transferId },
      include: { items: true },
    });

    if (!transfer) {
      return err(domainError('NOT_FOUND', 'Traslado no encontrado.', 404));
    }

    if (transfer.status !== TransferStatus.EN_TRANSITO) {
      return err(
        domainError(
          'CONFLICT',
          `El traslado ${transfer.transferNumber} ya fue procesado (${transfer.status}).`,
          409,
        ),
      );
    }

    const receivedMap = new Map(
      receivedItems.map((r) => [r.productId, new Decimal(r.receivedQtyInBase)]),
    );

    return this.uow.runInTransaction<Result<Record<string, unknown>, DomainError>>(
      async (tx) => {
        const lockPairs = transfer.items.flatMap((i) => [
          { productId: i.productId, warehouseId: transfer.originWarehouseId },
          { productId: i.productId, warehouseId: transfer.destWarehouseId },
        ]);
        const locked = await this.ledger.lockBalancesInOrder(tx, lockPairs);

        const shortages: Array<{
          productId: string;
          sentQty: string;
          receivedQty: string;
          missingQty: string;
        }> = [];

        for (const item of transfer.items) {
          const sentQty = new Decimal(item.sentQty.toString());
          const recQty = receivedMap.get(item.productId) ?? new Decimal(0);

          if (recQty.isNegative() || recQty.gt(sentQty)) {
            return err(
              domainError(
                'VALIDATION_ERROR',
                `Cantidad recibida inválida para producto ${item.productId} (máximo enviado: ${sentQty.toFixed(4)}).`,
                400,
              ),
            );
          }

          const originBal = locked.get(
            `${item.productId}:${transfer.originWarehouseId}`,
          )!;
          const destBal = locked.get(
            `${item.productId}:${transfer.destWarehouseId}`,
          )!;

          // Liberar lo que estaba En Tránsito
          const nextInTransit = Decimal.max(
            0,
            new Decimal(destBal.inTransitQty).minus(sentQty),
          );
          await tx.inventoryBalance.update({
            where: { id: destBal.id },
            data: { inTransitQty: nextInTransit.toFixed(4) },
          });

          if (recQty.gt(0)) {
            const entryRes = await this.ledger.applyEntry(tx, {
              productId: item.productId,
              warehouseId: transfer.destWarehouseId,
              quantityInBase: recQty,
              unitCost: new Decimal(originBal.averageCost),
              movementType: KardexMovementType.TRASLADO_ENTRADA,
              documentType: 'STOCK_TRANSFER',
              documentId: transfer.id,
              documentNumber: transfer.transferNumber,
              userId: actor.userId,
              recalculateCpp: true,
              notes: `Confirmación traslado ${transfer.transferNumber}`,
            });
            if (entryRes.isErr) return err(entryRes.error);
          }

          await tx.stockTransferItem.update({
            where: { id: item.id },
            data: { receivedQty: recQty.toFixed(4) },
          });

          if (recQty.lt(sentQty)) {
            shortages.push({
              productId: item.productId,
              sentQty: sentQty.toFixed(4),
              receivedQty: recQty.toFixed(4),
              missingQty: sentQty.minus(recQty).toFixed(4),
            });
          }
        }

        const finalStatus =
          shortages.length > 0
            ? TransferStatus.RECIBIDO_CON_FALTANTE
            : TransferStatus.RECIBIDO_COMPLETO;

        await tx.stockTransfer.update({
          where: { id: transfer.id },
          data: {
            status: finalStatus,
            receivedBy: actor.userId,
            receivedAt: new Date(),
          },
        });

        if (shortages.length > 0) {
          // Retención de diferencia en investigación asignada al transportista (RF-10)
          await tx.fraudAlert.create({
            data: {
              ruleCode: 'TRANSFER_IN_TRANSIT_SHORTAGE',
              severity: FraudSeverity.ALTA,
              branchId: actor.branchId,
              userId: actor.userId,
              description: `Faltante en traslado ${transfer.transferNumber}. Responsable transporte: ${transfer.driverName ?? 'Sin asignar'} (${transfer.vehiclePlate ?? 'N/A'}).`,
              payload: {
                transferId: transfer.id,
                transferNumber: transfer.transferNumber,
                driverName: transfer.driverName,
                vehiclePlate: transfer.vehiclePlate,
                shortages,
              },
            },
          });
        }

        await this.auditLogger.log(
          {
            userId: actor.userId,
            branchId: actor.branchId,
            ipAddress,
            module: 'INVENTORY',
            action: 'STOCK_TRANSFER_CONFIRMED',
            entityName: 'StockTransfer',
            entityId: transfer.id,
            afterData: { finalStatus, shortages },
          },
          tx,
        );

        return ok({
          id: transfer.id,
          transferNumber: transfer.transferNumber,
          status: finalStatus,
          shortages,
        });
      },
    );
  }

  async listOverdueTransfers(maxHoursInTransit = 24) {
    const cutoff = new Date(Date.now() - maxHoursInTransit * 60 * 60 * 1000);
    return this.prisma.stockTransfer.findMany({
      where: {
        status: TransferStatus.EN_TRANSITO,
        dispatchedAt: { lt: cutoff },
      },
      include: {
        originWarehouse: { select: { code: true, name: true } },
        destWarehouse: { select: { code: true, name: true } },
        items: true,
      },
      orderBy: { dispatchedAt: 'asc' },
    });
  }

  // ==========================================================================
  // RF-11: CONTEOS CÍCLICOS ABC CIEGOS, DOBLE RECONTEO, IRA Y AJUSTES
  // ==========================================================================

  async openCycleCount(
    actor: AuthenticatedUser,
    input: {
      warehouseId: string;
      scope: string;
      productIds: string[];
    },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const warehouse = await this.prisma.warehouse.findUnique({
      where: { id: input.warehouseId },
    });
    if (!warehouse) {
      return err(domainError('NOT_FOUND', 'Bodega no encontrada.', 404));
    }

    const uniqueIds = Array.from(new Set(input.productIds));
    const balances = await this.prisma.inventoryBalance.findMany({
      where: {
        warehouseId: warehouse.id,
        productId: { in: uniqueIds },
      },
    });
    const balMap = new Map(balances.map((b) => [b.productId, b]));
    const countNumber = `CNT-${Date.now()}`;

    const created = await this.prisma.$transaction(async (tx) => {
      const cc = await tx.cycleCount.create({
        data: {
          countNumber,
          warehouseId: warehouse.id,
          scope: input.scope.trim().toUpperCase(),
          status: CycleCountStatus.ABIERTO,
          createdBy: actor.userId,
          items: {
            create: uniqueIds.map((pid) => ({
              productId: pid,
              // Congela el saldo físico teórico en el instante del corte sin frenar la tienda
              frozenSystemQty: balMap.get(pid)?.physicalQty.toString() ?? '0.0000',
            })),
          },
        },
        include: { items: true },
      });

      await this.auditLogger.log(
        {
          userId: actor.userId,
          branchId: actor.branchId,
          ipAddress,
          module: 'INVENTORY',
          action: 'CYCLE_COUNT_OPENED',
          entityName: 'CycleCount',
          entityId: cc.id,
          afterData: {
            countNumber,
            warehouseCode: warehouse.code,
            scope: cc.scope,
            skuCount: uniqueIds.length,
          },
        },
        tx,
      );

      return cc;
    });

    return ok({
      id: created.id,
      countNumber: created.countNumber,
      warehouseId: created.warehouseId,
      scope: created.scope,
      status: created.status,
      skuCount: created.items.length,
    });
  }

  /**
   * Registra primer conteo (ciego) o segundo reconteo obligatorio cuando hay desviación (RF-11).
   */
  async submitBlindCount(
    actor: AuthenticatedUser,
    cycleCountId: string,
    input: {
      passNumber: 1 | 2;
      toleranceUnits?: number;
      counts: Array<{
        productId: string;
        countedQty: number;
        adjustmentReason?: AdjustmentReasonCode;
      }>;
    },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const cc = await this.prisma.cycleCount.findUnique({
      where: { id: cycleCountId },
      include: { items: true },
    });

    if (!cc) {
      return err(domainError('NOT_FOUND', 'Conteo cíclico no encontrado.', 404));
    }

    if (cc.status === CycleCountStatus.CERRADO) {
      return err(
        domainError('CONFLICT', 'Este conteo cíclico ya fue cerrado.', 409),
      );
    }

    if (input.passNumber === 2 && cc.status !== CycleCountStatus.RECONTEO_REQUERIDO) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          'El conteo no requiere segundo reconteo en este momento.',
          400,
        ),
      );
    }

    const itemMap = new Map(cc.items.map((i) => [i.productId, i]));
    const tolerance = new Decimal(input.toleranceUnits ?? 0);
    const skusRequiringRecount: string[] = [];

    await this.prisma.$transaction(async (tx) => {
      for (const c of input.counts) {
        const item = itemMap.get(c.productId);
        if (!item) continue;

        const counted = new Decimal(c.countedQty);
        const frozen = new Decimal(item.frozenSystemQty.toString());
        const diffAbs = counted.minus(frozen).abs();

        if (input.passNumber === 1) {
          await tx.cycleCountItem.update({
            where: { id: item.id },
            data: {
              firstCountQty: counted.toFixed(4),
              adjustmentReason: c.adjustmentReason ?? item.adjustmentReason,
            },
          });

          if (diffAbs.gt(tolerance)) {
            skusRequiringRecount.push(item.productId);
          }
        } else {
          await tx.cycleCountItem.update({
            where: { id: item.id },
            data: {
              secondCountQty: counted.toFixed(4),
              adjustmentReason: c.adjustmentReason ?? item.adjustmentReason,
            },
          });
        }
      }

      const nextStatus =
        input.passNumber === 1 && skusRequiringRecount.length > 0
          ? CycleCountStatus.RECONTEO_REQUERIDO
          : CycleCountStatus.PENDIENTE_APROBACION;

      await tx.cycleCount.update({
        where: { id: cc.id },
        data: { status: nextStatus },
      });

      await this.auditLogger.log(
        {
          userId: actor.userId,
          branchId: actor.branchId,
          ipAddress,
          module: 'INVENTORY',
          action:
            input.passNumber === 1
              ? 'CYCLE_COUNT_FIRST_PASS_SUBMITTED'
              : 'CYCLE_COUNT_SECOND_PASS_SUBMITTED',
          entityName: 'CycleCount',
          entityId: cc.id,
          afterData: {
            nextStatus,
            recountRequiredCount: skusRequiringRecount.length,
          },
        },
        tx,
      );
    });

    return ok({
      cycleCountId: cc.id,
      countNumber: cc.countNumber,
      passNumber: input.passNumber,
      status:
        input.passNumber === 1 && skusRequiringRecount.length > 0
          ? CycleCountStatus.RECONTEO_REQUERIDO
          : CycleCountStatus.PENDIENTE_APROBACION,
      // Solo se devuelven los IDs que requieren reconteo; NUNCA el saldo teórico (conteo ciego)
      skusRequiringRecount,
    });
  }

  /**
   * Aprobación administrativa de ajustes de conteo cíclico (RF-11).
   * Aplica diferencias al Kardex, calcula IRA y valorización, y desbloquea SKUs CB-02.
   */
  async approveAndPostAdjustments(
    actor: AuthenticatedUser,
    cycleCountId: string,
    defaultReason: AdjustmentReasonCode,
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const cc = await this.prisma.cycleCount.findUnique({
      where: { id: cycleCountId },
      include: { items: true },
    });

    if (!cc) {
      return err(domainError('NOT_FOUND', 'Conteo cíclico no encontrado.', 404));
    }

    if (cc.status !== CycleCountStatus.PENDIENTE_APROBACION) {
      return err(
        domainError(
          'CONFLICT',
          `El conteo ${cc.countNumber} debe estar en PENDIENTE_APROBACION (actual: ${cc.status}).`,
          409,
        ),
      );
    }

    return this.uow.runInTransaction<Result<Record<string, unknown>, DomainError>>(
      async (tx) => {
        let exactMatches = 0;
        let surplusValuation = new Decimal(0);
        let shortageValuation = new Decimal(0);

        for (const item of cc.items) {
          const finalCountRaw = item.secondCountQty ?? item.firstCountQty;
          if (finalCountRaw === null) {
            return err(
              domainError(
                'VALIDATION_ERROR',
                `El producto ${item.productId} no tiene conteo registrado.`,
                400,
              ),
            );
          }

          const frozen = new Decimal(item.frozenSystemQty.toString());
          const finalCount = new Decimal(finalCountRaw.toString());
          const diff = finalCount.minus(frozen);
          const reason = item.adjustmentReason ?? defaultReason;

          if (diff.isZero()) {
            exactMatches += 1;
          } else if (diff.gt(0)) {
            const bal = await tx.inventoryBalance.findUnique({
              where: {
                productId_warehouseId: {
                  productId: item.productId,
                  warehouseId: cc.warehouseId,
                },
              },
            });
            const unitCost = new Decimal(bal?.averageCost.toString() ?? '0');

            const entryRes = await this.ledger.applyEntry(tx, {
              productId: item.productId,
              warehouseId: cc.warehouseId,
              quantityInBase: diff,
              unitCost,
              movementType: KardexMovementType.AJUSTE_POSITIVO,
              documentType: 'CYCLE_COUNT',
              documentId: cc.id,
              documentNumber: cc.countNumber,
              userId: actor.userId,
              recalculateCpp: false,
              notes: `Ajuste positivo conteo (${reason})`,
            });
            if (entryRes.isErr) return err(entryRes.error);

            surplusValuation = surplusValuation.plus(diff.times(unitCost));
          } else {
            const absDiff = diff.abs();
            const exitRes = await this.ledger.applyExit(tx, {
              productId: item.productId,
              warehouseId: cc.warehouseId,
              quantityInBase: absDiff,
              movementType: KardexMovementType.AJUSTE_NEGATIVO,
              documentType: 'CYCLE_COUNT',
              documentId: cc.id,
              documentNumber: cc.countNumber,
              userId: actor.userId,
              allowWhenSalesBlocked: true,
              notes: `Ajuste negativo conteo (${reason})`,
            });
            if (exitRes.isErr) return err(exitRes.error);

            shortageValuation = shortageValuation.plus(
              absDiff.times(exitRes.value.unitCostApplied),
            );
          }

          // Desbloquear SKU si estaba bloqueado por stock fantasma (CB-02)
          await tx.inventoryBalance.updateMany({
            where: {
              productId: item.productId,
              warehouseId: cc.warehouseId,
              salesBlocked: true,
            },
            data: { salesBlocked: false },
          });

          if (!item.adjustmentReason && !diff.isZero()) {
            await tx.cycleCountItem.update({
              where: { id: item.id },
              data: { adjustmentReason: reason },
            });
          }
        }

        const totalSkus = cc.items.length;
        const iraPercent =
          totalSkus > 0
            ? Number(((exactMatches / totalSkus) * 100).toFixed(2))
            : 100;

        await tx.cycleCount.update({
          where: { id: cc.id },
          data: {
            status: CycleCountStatus.CERRADO,
            approvedBy: actor.userId,
            closedAt: new Date(),
          },
        });

        await this.auditLogger.log(
          {
            userId: actor.userId,
            branchId: actor.branchId,
            ipAddress,
            module: 'INVENTORY',
            action: 'CYCLE_COUNT_APPROVED_AND_POSTED',
            entityName: 'CycleCount',
            entityId: cc.id,
            afterData: {
              countNumber: cc.countNumber,
              iraPercent,
              surplusValuation: surplusValuation.toFixed(4),
              shortageValuation: shortageValuation.toFixed(4),
            },
          },
          tx,
        );

        return ok({
          cycleCountId: cc.id,
          countNumber: cc.countNumber,
          status: CycleCountStatus.CERRADO,
          totalSkus,
          exactMatches,
          iraPercent,
          surplusValuation: surplusValuation.toFixed(4),
          shortageValuation: shortageValuation.toFixed(4),
          netEconomicImpact: surplusValuation.minus(shortageValuation).toFixed(4),
        });
      },
    );
  }
}