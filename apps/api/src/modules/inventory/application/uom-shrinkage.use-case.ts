import { Inject, Injectable } from '@nestjs/common';
import { FraudSeverity, KardexMovementType } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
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

export interface ConversionPreviewOutput {
  productId: string;
  sku: string;
  requestedQty: string;
  requestedUom: string;
  baseUom: string;
  factorToBase: string;
  convertedBaseQty: string;
  estimatedUnitCostInRequestedUom: string;
  availableInBase: string;
  equivalentPacksAvailable: Array<{ uomCode: string; uomName: string; quantity: string }>;
}

@Injectable()
export class UomShrinkageUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: InventoryLedgerService,
    @Inject(UNIT_OF_WORK_PORT)
    private readonly uow: UnitOfWorkPort,
    @Inject(AUDIT_LOGGER_PORT)
    private readonly auditLogger: AuditLoggerPort,
  ) {}

  /**
   * Convierte cualquier unidad de compra/venta a la unidad base de Kardex y devuelve
   * simultáneamente existencias en unidad base y empaques equivalentes (RF-06).
   */
  async convertToBase(params: {
    productId: string;
    warehouseId?: string;
    uomCode: string;
    quantity: number;
  }): Promise<Result<ConversionPreviewOutput, DomainError>> {
    const qty = new Decimal(params.quantity);
    if (qty.lte(0)) {
      return err(
        domainError('VALIDATION_ERROR', 'La cantidad debe ser mayor a cero.', 400),
      );
    }

    const product = await this.prisma.product.findUnique({
      where: { id: params.productId },
      include: {
        baseUom: true,
        unitConversions: { include: { uom: true } },
        inventoryBalances: params.warehouseId
          ? { where: { warehouseId: params.warehouseId } }
          : true,
      },
    });

    if (!product) {
      return err(domainError('NOT_FOUND', 'Producto no encontrado.', 404));
    }

    const targetCode = params.uomCode.trim().toUpperCase();
    let factor = new Decimal(1);
    let allowDecimals = product.baseUom.allowDecimals;

    if (targetCode !== product.baseUom.code) {
      const conv = product.unitConversions.find((c) => c.uom.code === targetCode);
      if (!conv) {
        return err(
          domainError(
            'VALIDATION_ERROR',
            `La unidad '${targetCode}' no está habilitada para el SKU ${product.sku}.`,
            400,
          ),
        );
      }
      factor = new Decimal(conv.factorToBase.toString());
      allowDecimals = conv.uom.allowDecimals;
    }

    if (!allowDecimals && !qty.isInteger()) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          `La unidad '${targetCode}' no admite cantidades decimales.`,
          400,
        ),
      );
    }

    const convertedBaseQty = qty.times(factor);
    const totalAvailableBase = product.inventoryBalances.reduce(
      (acc, b) => acc.plus(new Decimal(b.availableQty.toString())),
      new Decimal(0),
    );
    const avgCostBase =
      product.inventoryBalances.length > 0
        ? new Decimal(product.inventoryBalances[0].averageCost.toString())
        : new Decimal(0);

    const equivalentPacksAvailable = product.unitConversions.map((c) => {
      const f = new Decimal(c.factorToBase.toString());
      return {
        uomCode: c.uom.code,
        uomName: c.uom.name,
        quantity: f.gt(0) ? totalAvailableBase.dividedBy(f).toFixed(4) : '0.0000',
      };
    });

    return ok({
      productId: product.id,
      sku: product.sku,
      requestedQty: qty.toFixed(4),
      requestedUom: targetCode,
      baseUom: product.baseUom.code,
      factorToBase: factor.toFixed(6),
      convertedBaseQty: convertedBaseQty.toFixed(4),
      estimatedUnitCostInRequestedUom: avgCostBase.times(factor).toFixed(4),
      availableInBase: totalAvailableBase.toFixed(4),
      equivalentPacksAvailable,
    });
  }

  /**
   * Registra salida por Merma Técnica de Corte (CB-05) en materiales cortables o a granel.
   * Valida el umbral mensual porcentual configurado en la categoría; al superarlo,
   * bloquea ajustes automáticos y dispara alerta antifraude a Auditoría.
   */
  async registerCuttingShrinkage(
    actor: AuthenticatedUser,
    input: {
      productId: string;
      warehouseId: string;
      shrinkageQtyInBase: number;
      notes: string;
    },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const qty = new Decimal(input.shrinkageQtyInBase);
    if (qty.lte(0)) {
      return err(
        domainError('VALIDATION_ERROR', 'La cantidad de merma debe ser mayor a cero.', 400),
      );
    }

    const product = await this.prisma.product.findUnique({
      where: { id: input.productId },
      include: { category: true, baseUom: true },
    });

    if (!product) {
      return err(domainError('NOT_FOUND', 'Producto no encontrado.', 404));
    }

    if (!product.isCuttable) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          `El artículo ${product.sku} no está marcado como material cortable/fraccionable (CB-05).`,
          400,
        ),
      );
    }

    const maxPct = new Decimal(product.category.maxShrinkagePercent.toString());
    if (maxPct.lte(0)) {
      return err(
        domainError(
          'SHRINKAGE_LIMIT_EXCEEDED',
          `La categoría '${product.category.name}' tiene tope de merma 0%. Requiere ajuste aprobado por Gerencia.`,
          422,
        ),
      );
    }

    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    startOfMonth.setHours(0, 0, 0, 0);

    // Calcular volumen mensual operado (ventas + salidas de fraccionamiento) + saldo físico actual
    const [monthlyExitsAgg, monthlyShrinkageAgg, currentBalance] =
      await Promise.all([
        this.prisma.kardexMovement.aggregate({
          where: {
            productId: product.id,
            warehouseId: input.warehouseId,
            createdAt: { gte: startOfMonth },
            movementType: {
              in: [
                KardexMovementType.VENTA_POS,
                KardexMovementType.VENTA_CUSTODIA_RESERVA,
                KardexMovementType.KIT_EXPLOSION_SALIDA,
                KardexMovementType.COMPRA_RECEPCION,
              ],
            },
          },
          _sum: { quantityDelta: true },
        }),
        this.prisma.kardexMovement.aggregate({
          where: {
            productId: product.id,
            warehouseId: input.warehouseId,
            createdAt: { gte: startOfMonth },
            movementType: KardexMovementType.MERMA_CORTE,
          },
          _sum: { quantityDelta: true },
        }),
        this.prisma.inventoryBalance.findUnique({
          where: {
            productId_warehouseId: {
              productId: product.id,
              warehouseId: input.warehouseId,
            },
          },
        }),
      ]);

    const currentStock = currentBalance
      ? new Decimal(currentBalance.physicalQty.toString())
      : new Decimal(0);
    const operatedVolume = new Decimal(
      monthlyExitsAgg._sum.quantityDelta?.toString() ?? '0',
    )
      .abs()
      .plus(currentStock);

    const accumulatedShrinkage = new Decimal(
      monthlyShrinkageAgg._sum.quantityDelta?.toString() ?? '0',
    )
      .abs()
      .plus(qty);

    const maxAllowedQty = operatedVolume.times(maxPct).dividedBy(100);

    if (operatedVolume.lte(0) || accumulatedShrinkage.gt(maxAllowedQty)) {
      const effectivePct = operatedVolume.gt(0)
        ? accumulatedShrinkage.dividedBy(operatedVolume).times(100).toFixed(2)
        : '100.00';

      // Bloqueo automático + alerta antifraude a Auditoría (CB-05)
      await this.prisma.fraudAlert.create({
        data: {
          ruleCode: 'SHRINKAGE_LIMIT_EXCEEDED',
          severity: FraudSeverity.ALTA,
          branchId: actor.branchId,
          userId: actor.userId,
          description: `Merma acumulada mensual del SKU ${product.sku} (${effectivePct}%) supera el tope de categoría (${maxPct.toFixed(2)}%). Ajuste automático bloqueado.`,
          payload: {
            productId: product.id,
            sku: product.sku,
            warehouseId: input.warehouseId,
            requestedQty: qty.toFixed(4),
            accumulatedShrinkage: accumulatedShrinkage.toFixed(4),
            maxAllowedQty: maxAllowedQty.toFixed(4),
            maxPct: maxPct.toFixed(2),
          },
        },
      });

      await this.auditLogger.log({
        userId: actor.userId,
        branchId: actor.branchId,
        ipAddress,
        module: 'INVENTORY',
        action: 'CUTTING_SHRINKAGE_BLOCKED_CB05',
        entityName: 'Product',
        entityId: product.id,
        metadata: {
          requestedQty: qty.toFixed(4),
          accumulatedShrinkage: accumulatedShrinkage.toFixed(4),
          maxAllowedQty: maxAllowedQty.toFixed(4),
        },
      });

      return err(
        domainError(
          'SHRINKAGE_LIMIT_EXCEEDED',
          `Tope mensual de merma técnica superado (${effectivePct}% > ${maxPct.toFixed(2)}%). Se bloqueó el ajuste automático y se notificó a Auditoría (CB-05).`,
          422,
          {
            accumulatedShrinkage: accumulatedShrinkage.toFixed(4),
            maxAllowedQty: maxAllowedQty.toFixed(4),
          },
        ),
      );
    }

    const docId = uuidv4();
    const docNumber = `MRM-${Date.now()}`;

    const mutation = await this.uow.runInTransaction(async (tx) => {
      const exitRes = await this.ledger.applyExit(tx, {
        productId: product.id,
        warehouseId: input.warehouseId,
        quantityInBase: qty,
        movementType: KardexMovementType.MERMA_CORTE,
        documentType: 'MERMA_CORTE',
        documentId: docId,
        documentNumber: docNumber,
        userId: actor.userId,
        allowWhenSalesBlocked: true,
        notes: input.notes.trim(),
      });

      if (exitRes.isErr) return err(exitRes.error);

      await this.auditLogger.log(
        {
          userId: actor.userId,
          branchId: actor.branchId,
          ipAddress,
          module: 'INVENTORY',
          action: 'CUTTING_SHRINKAGE_RECORDED',
          entityName: 'KardexMovement',
          entityId: exitRes.value.kardexMovementId,
          afterData: {
            sku: product.sku,
            qty: qty.toFixed(4),
            accumulatedMonthly: accumulatedShrinkage.toFixed(4),
            maxAllowedMonthly: maxAllowedQty.toFixed(4),
          },
        },
        tx,
      );

      return ok({
        documentNumber: docNumber,
        kardexMovementId: exitRes.value.kardexMovementId,
        sku: product.sku,
        shrinkageQty: qty.toFixed(4),
        newAvailableQty: exitRes.value.newAvailableQty.toFixed(4),
        unitCost: exitRes.value.unitCostApplied.toFixed(4),
        monthlyAllowanceRemaining: maxAllowedQty
          .minus(accumulatedShrinkage)
          .toFixed(4),
      });
    });

    return mutation;
  }
}