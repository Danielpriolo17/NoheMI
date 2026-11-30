import { Inject, Injectable } from '@nestjs/common';
import {
  GoodsReceiptStatus,
  KardexMovementType,
  PurchaseOrderStatus,
} from '@prisma/client';
import {
  AUDIT_LOGGER_PORT,
  AuditLoggerPort,
  TransactionClient,
  UNIT_OF_WORK_PORT,
  UnitOfWorkPort,
} from '../../../shared/application/ports';
import { Decimal } from '../../../shared/domain/decimal';
import { DomainError, domainError } from '../../../shared/domain/domain-error';
import { err, ok, Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { AuthenticatedUser } from '../../security/domain/auth.types';
import { InventoryLedgerService } from './inventory-ledger.service';

export interface CreateSupplierInput {
  taxId: string;
  businessName: string;
  contactName?: string;
  email?: string;
  phone?: string;
  paymentTermDays?: number;
  leadTimeDays?: number;
  earlyPayDiscount?: number;
}

export interface CreatePurchaseOrderInput {
  supplierId: string;
  warehouseId: string;
  expectedAt?: string;
  items: Array<{
    productId: string;
    uomCode: string;
    orderedQty: number;
    unitPrice: number;
  }>;
}

export interface BlindGoodsReceiptInput {
  purchaseOrderId: string;
  supplierInvoiceNum: string;
  freightCost?: number;
  insuranceCost?: number;
  items: Array<{
    productId: string;
    countedQtyInBase: number;
    damagedQtyInBase?: number;
    serialNumbers?: string[];
  }>;
}

export interface MarginErosionWarning {
  productId: string;
  sku: string;
  newAverageCost: string;
  currentSalePrice: string;
  resultingMarginPct: string;
  minMarginPct: string;
  suggestedSalePrice: string;
}

@Injectable()
export class ProcurementUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: InventoryLedgerService,
    @Inject(UNIT_OF_WORK_PORT)
    private readonly uow: UnitOfWorkPort,
    @Inject(AUDIT_LOGGER_PORT)
    private readonly auditLogger: AuditLoggerPort,
  ) {}

  // --- PROVEEDORES ---

  async createSupplier(
    actor: AuthenticatedUser,
    input: CreateSupplierInput,
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const taxId = input.taxId.trim().toUpperCase();
    const exists = await this.prisma.supplier.findUnique({ where: { taxId } });
    if (exists) {
      return err(
        domainError('CONFLICT', `El proveedor con NIT/ID ${taxId} ya existe.`, 409),
      );
    }

    const supplier = await this.prisma.supplier.create({
      data: {
        taxId,
        businessName: input.businessName.trim(),
        contactName: input.contactName?.trim() ?? null,
        email: input.email?.trim().toLowerCase() ?? null,
        phone: input.phone?.trim() ?? null,
        paymentTermDays: input.paymentTermDays ?? 30,
        leadTimeDays: input.leadTimeDays ?? 5,
        earlyPayDiscount: input.earlyPayDiscount ?? 0,
      },
    });

    await this.auditLogger.log({
      userId: actor.userId,
      branchId: actor.branchId,
      ipAddress,
      module: 'PROCUREMENT',
      action: 'SUPPLIER_CREATED',
      entityName: 'Supplier',
      entityId: supplier.id,
      afterData: { taxId: supplier.taxId, businessName: supplier.businessName },
    });

    return ok(supplier as unknown as Record<string, unknown>);
  }

  async listSuppliers() {
    return this.prisma.supplier.findMany({
      orderBy: { businessName: 'asc' },
    });
  }

  // --- ÓRDENES DE COMPRA (OC) ---

  async createPurchaseOrder(
    actor: AuthenticatedUser,
    input: CreatePurchaseOrderInput,
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const [supplier, warehouse] = await Promise.all([
      this.prisma.supplier.findUnique({ where: { id: input.supplierId } }),
      this.prisma.warehouse.findUnique({ where: { id: input.warehouseId } }),
    ]);

    if (!supplier || !supplier.isActive) {
      return err(domainError('NOT_FOUND', 'Proveedor no encontrado o inactivo.', 404));
    }
    if (!warehouse || !warehouse.allowsReceiving) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          'La bodega destino no existe o no está habilitada para recepción de proveedores.',
          400,
        ),
      );
    }

    const productIds = input.items.map((i) => i.productId);
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds } },
      include: {
        baseUom: true,
        taxRule: true,
        unitConversions: { include: { uom: true } },
      },
    });
    const productMap = new Map(products.map((p) => [p.id, p]));

    let subtotal = new Decimal(0);
    let taxTotal = new Decimal(0);

    const preparedItems: Array<{
      productId: string;
      uomCode: string;
      factorToBase: Decimal;
      orderedQty: Decimal;
      unitPrice: Decimal;
    }> = [];

    for (const item of input.items) {
      const prod = productMap.get(item.productId);
      if (!prod || !prod.isActive || prod.isKit) {
        return err(
          domainError(
            'VALIDATION_ERROR',
            `Producto ${item.productId} inválido, inactivo o es un Kit (compre los componentes).`,
            400,
          ),
        );
      }

      const uomCode = item.uomCode.trim().toUpperCase();
      let factor = new Decimal(1);
      if (uomCode !== prod.baseUom.code) {
        const conv = prod.unitConversions.find((c) => c.uom.code === uomCode);
        if (!conv) {
          return err(
            domainError(
              'VALIDATION_ERROR',
              `Unidad de compra '${uomCode}' no configurada para SKU ${prod.sku}.`,
              400,
            ),
          );
        }
        factor = new Decimal(conv.factorToBase.toString());
      }

      const qty = new Decimal(item.orderedQty);
      const price = new Decimal(item.unitPrice);
      const lineSub = qty.times(price);
      const taxRate = new Decimal(prod.taxRule.ratePercent.toString());
      const lineTax = prod.taxRule.isRetention
        ? new Decimal(0)
        : lineSub.times(taxRate).dividedBy(100);

      subtotal = subtotal.plus(lineSub);
      taxTotal = taxTotal.plus(lineTax);

      preparedItems.push({
        productId: prod.id,
        uomCode,
        factorToBase: factor,
        orderedQty: qty,
        unitPrice: price,
      });
    }

    const total = subtotal.plus(taxTotal);
    const orderNumber = `OC-${Date.now()}`;

    const created = await this.prisma.$transaction(async (tx) => {
      const po = await tx.purchaseOrder.create({
        data: {
          orderNumber,
          supplierId: supplier.id,
          warehouseId: warehouse.id,
          status: PurchaseOrderStatus.BORRADOR,
          expectedAt: input.expectedAt ? new Date(input.expectedAt) : null,
          subtotal: subtotal.toFixed(4),
          taxTotal: taxTotal.toFixed(4),
          total: total.toFixed(4),
          createdBy: actor.userId,
          items: {
            create: preparedItems.map((pi) => ({
              productId: pi.productId,
              uomCode: pi.uomCode,
              factorToBase: pi.factorToBase.toFixed(6),
              orderedQty: pi.orderedQty.toFixed(4),
              unitPrice: pi.unitPrice.toFixed(4),
            })),
          },
        },
        include: {
          supplier: { select: { taxId: true, businessName: true } },
          warehouse: { select: { code: true, name: true } },
          items: {
            include: {
              product: { select: { sku: true, name: true, requiresSerial: true } },
            },
          },
        },
      });

      await this.auditLogger.log(
        {
          userId: actor.userId,
          branchId: actor.branchId,
          ipAddress,
          module: 'PROCUREMENT',
          action: 'PURCHASE_ORDER_CREATED',
          entityName: 'PurchaseOrder',
          entityId: po.id,
          afterData: { orderNumber: po.orderNumber, total: po.total.toString() },
        },
        tx,
      );

      return po;
    });

    return ok(created as unknown as Record<string, unknown>);
  }

  async approvePurchaseOrder(
    actor: AuthenticatedUser,
    purchaseOrderId: string,
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const po = await this.prisma.purchaseOrder.findUnique({
      where: { id: purchaseOrderId },
    });
    if (!po) {
      return err(domainError('NOT_FOUND', 'Orden de compra no encontrada.', 404));
    }
    if (po.status !== PurchaseOrderStatus.BORRADOR) {
      return err(
        domainError(
          'CONFLICT',
          `La OC ${po.orderNumber} está en estado ${po.status} y no puede aprobarse.`,
          409,
        ),
      );
    }

    const updated = await this.prisma.purchaseOrder.update({
      where: { id: po.id },
      data: {
        status: PurchaseOrderStatus.APROBADA,
        approvedBy: actor.userId,
      },
    });

    await this.auditLogger.log({
      userId: actor.userId,
      branchId: actor.branchId,
      ipAddress,
      module: 'PROCUREMENT',
      action: 'PURCHASE_ORDER_APPROVED',
      entityName: 'PurchaseOrder',
      entityId: po.id,
      beforeData: { status: po.status },
      afterData: { status: updated.status },
    });

    return ok(updated as unknown as Record<string, unknown>);
  }

  /**
   * Vista de OC para bodega (Recepción Ciega - RF-08 / CB-07):
   * Si el usuario no tiene permiso de ver costos/teóricos, omite precios y cantidades pedidas.
   */
  async getPurchaseOrderView(actor: AuthenticatedUser, purchaseOrderId: string) {
    const po = await this.prisma.purchaseOrder.findUnique({
      where: { id: purchaseOrderId },
      include: {
        supplier: { select: { id: true, taxId: true, businessName: true } },
        warehouse: { select: { id: true, code: true, name: true } },
        items: {
          include: {
            product: {
              select: {
                id: true,
                sku: true,
                name: true,
                requiresSerial: true,
                baseUom: { select: { code: true, name: true } },
                barcodes: { select: { barcode: true, isPrimary: true } },
              },
            },
          },
        },
      },
    });

    if (!po) {
      return err(domainError('NOT_FOUND', 'Orden de compra no encontrada.', 404));
    }

    if (!actor.canViewCashExpected) {
      // Barrera antifraude 1 (CB-07): el bodeguero solo ve qué SKUs vienen, nunca cuánto se pidió ni a qué costo
      return ok({
        id: po.id,
        orderNumber: po.orderNumber,
        status: po.status,
        supplier: po.supplier,
        warehouse: po.warehouse,
        expectedAt: po.expectedAt,
        blindMode: true,
        items: po.items.map((item) => ({
          productId: item.productId,
          sku: item.product.sku,
          name: item.product.name,
          baseUom: item.product.baseUom,
          requiresSerial: item.product.requiresSerial,
          barcodes: item.product.barcodes,
        })),
      });
    }

    return ok({ ...po, blindMode: false });
  }

  // --- RECEPCIÓN CIEGA DE MERCANCÍA (RF-08) ---

  async registerBlindReceipt(
    actor: AuthenticatedUser,
    input: BlindGoodsReceiptInput,
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const po = await this.prisma.purchaseOrder.findUnique({
      where: { id: input.purchaseOrderId },
      include: {
        supplier: true,
        items: {
          include: {
            product: { include: { category: true } },
          },
        },
      },
    });

    if (!po) {
      return err(domainError('NOT_FOUND', 'Orden de compra no encontrada.', 404));
    }

    if (
      po.status !== PurchaseOrderStatus.APROBADA &&
      po.status !== PurchaseOrderStatus.PARCIALMENTE_RECIBIDA
    ) {
      return err(
        domainError(
          'CONFLICT',
          `La OC ${po.orderNumber} no está habilitada para recepción (estado: ${po.status}).`,
          409,
        ),
      );
    }

    // Evitar factura de proveedor duplicada en CxP
    const dupInvoice = await this.prisma.accountPayable.findUnique({
      where: {
        supplierId_supplierInvoiceNum: {
          supplierId: po.supplierId,
          supplierInvoiceNum: input.supplierInvoiceNum.trim(),
        },
      },
    });
    if (dupInvoice) {
      return err(
        domainError(
          'CONFLICT',
          `La factura '${input.supplierInvoiceNum}' ya fue causada para este proveedor.`,
          409,
        ),
      );
    }

    const poItemMap = new Map(po.items.map((i) => [i.productId, i]));
    const extraCharges = new Decimal(input.freightCost ?? 0).plus(
      new Decimal(input.insuranceCost ?? 0),
    );

    // 1. Validar líneas, seriales obligatorios (RF-09) y calcular valor base para prorrateo
    let totalGoodMerchandiseValue = new Decimal(0);
    let hasDiscrepancies = false;

    const evaluatedLines: Array<{
      productId: string;
      sku: string;
      countedQtyInBase: Decimal;
      damagedQtyInBase: Decimal;
      expectedRemainingInBase: Decimal;
      baseUnitCost: Decimal;
      lineMerchValue: Decimal;
      serialNumbers: string[];
    }> = [];

    for (const line of input.items) {
      const poItem = poItemMap.get(line.productId);
      if (!poItem) {
        return err(
          domainError(
            'VALIDATION_ERROR',
            `El producto ${line.productId} no pertenece a la OC ${po.orderNumber}.`,
            400,
          ),
        );
      }

      const counted = new Decimal(line.countedQtyInBase);
      const damaged = new Decimal(line.damagedQtyInBase ?? 0);
      if (counted.isNegative() || damaged.isNegative() || counted.plus(damaged).lte(0)) {
        return err(
          domainError(
            'VALIDATION_ERROR',
            `Cantidades inválidas para SKU ${poItem.product.sku}.`,
            400,
          ),
        );
      }

      // Validación de números de serie obligatorios en recepción (RF-09)
      const serials = (line.serialNumbers ?? []).map((s) => s.trim()).filter(Boolean);
      if (poItem.product.requiresSerial) {
        if (!counted.isInteger() || serials.length !== counted.toNumber()) {
          return err(
            domainError(
              'VALIDATION_ERROR',
              `El SKU seriado ${poItem.product.sku} requiere exactamente ${counted.toFixed(0)} número(s) de serie únicos.`,
              400,
            ),
          );
        }
        if (new Set(serials).size !== serials.length) {
          return err(
            domainError(
              'VALIDATION_ERROR',
              `Existen números de serie duplicados para ${poItem.product.sku}.`,
              400,
            ),
          );
        }
      }

      const factor = new Decimal(poItem.factorToBase.toString());
      const remainingInOrderUom = new Decimal(poItem.orderedQty.toString()).minus(
        new Decimal(poItem.receivedQty.toString()),
      );
      const expectedRemainingInBase = remainingInOrderUom.times(factor);

      // Detección de discrepancia: sobrante, faltante o mercancía averiada
      if (damaged.gt(0) || !counted.eq(expectedRemainingInBase)) {
        hasDiscrepancies = true;
      }

      const baseUnitCost = new Decimal(poItem.unitPrice.toString()).dividedBy(factor);
      const lineMerchValue = counted.times(baseUnitCost);
      totalGoodMerchandiseValue = totalGoodMerchandiseValue.plus(lineMerchValue);

      evaluatedLines.push({
        productId: poItem.productId,
        sku: poItem.product.sku,
        countedQtyInBase: counted,
        damagedQtyInBase: damaged,
        expectedRemainingInBase,
        baseUnitCost,
        lineMerchValue,
        serialNumbers: serials,
      });
    }

    // Si faltó contar algún ítem pendiente de la OC, marcar discrepancia
    if (evaluatedLines.length < po.items.filter((i) => new Decimal(i.orderedQty.toString()).gt(new Decimal(i.receivedQty.toString()))).length) {
      hasDiscrepancies = true;
    }

    const receiptNumber = `REC-${Date.now()}`;

    const result = await this.uow.runInTransaction<
      Result<Record<string, unknown>, DomainError>
    >(async (tx) => {
      const receipt = await tx.goodsReceipt.create({
        data: {
          receiptNumber,
          purchaseOrderId: po.id,
          warehouseId: po.warehouseId,
          supplierInvoiceNum: input.supplierInvoiceNum.trim(),
          freightCost: new Decimal(input.freightCost ?? 0).toFixed(4),
          insuranceCost: new Decimal(input.insuranceCost ?? 0).toFixed(4),
          status: hasDiscrepancies
            ? GoodsReceiptStatus.CON_DISCREPANCIA
            : GoodsReceiptStatus.APROBADA,
          hasDiscrepancies,
          receivedBy: actor.userId,
          approvedBy: hasDiscrepancies ? null : actor.userId,
        },
      });

      for (const line of evaluatedLines) {
        // Prorrateo de flete y seguro sobre el valor de cada artículo (RF-08)
        let landedUnitCost = line.baseUnitCost;
        if (extraCharges.gt(0) && totalGoodMerchandiseValue.gt(0) && line.countedQtyInBase.gt(0)) {
          const share = line.lineMerchValue.dividedBy(totalGoodMerchandiseValue);
          const extraPerUnit = extraCharges.times(share).dividedBy(line.countedQtyInBase);
          landedUnitCost = line.baseUnitCost.plus(extraPerUnit);
        }

        await tx.goodsReceiptItem.create({
          data: {
            goodsReceiptId: receipt.id,
            productId: line.productId,
            countedQtyInBase: line.countedQtyInBase.toFixed(4),
            damagedQtyInBase: line.damagedQtyInBase.toFixed(4),
            expectedQtyInBase: line.expectedRemainingInBase.toFixed(4),
            landedUnitCost: landedUnitCost.toFixed(4),
          },
        });

        // Registrar números de serie (quedan PENDING_APPROVAL si hay discrepancia)
        if (line.serialNumbers.length > 0) {
          for (const sn of line.serialNumbers) {
            await tx.productSerial.create({
              data: {
                productId: line.productId,
                warehouseId: po.warehouseId,
                serialNumber: sn,
                status: hasDiscrepancies ? 'PENDING_APPROVAL' : 'IN_STOCK',
                goodsReceiptId: receipt.id,
              },
            });
          }
        }
      }

      if (hasDiscrepancies) {
        // Acta de discrepancia: exige aprobación gerencial antes de mover Kardex/CPP/CxP
        await tx.outboxEvent.create({
          data: {
            eventType: 'GOODS_RECEIPT_DISCREPANCY_REPORT',
            aggregateId: receipt.id,
            payload: {
              receiptNumber,
              purchaseOrderNumber: po.orderNumber,
              receivedBy: actor.userId,
            },
          },
        });

        await this.auditLogger.log(
          {
            userId: actor.userId,
            branchId: actor.branchId,
            ipAddress,
            module: 'PROCUREMENT',
            action: 'GOODS_RECEIPT_DISCREPANCY_PENDING_APPROVAL',
            entityName: 'GoodsReceipt',
            entityId: receipt.id,
            afterData: { receiptNumber, status: receipt.status },
          },
          tx,
        );

        return ok({
          id: receipt.id,
          receiptNumber,
          status: receipt.status,
          hasDiscrepancies: true,
          message:
            'Conteo registrado con discrepancias respecto a la OC. Se generó acta pendiente de aprobación gerencial.',
        });
      }

      // Sin discrepancias: impactar Kardex + CPP + CxP inmediatamente
      const posted = await this.postApprovedReceiptInTx(tx, receipt.id, actor, ipAddress);
      if (posted.isErr) return err(posted.error);

      return ok(posted.value);
    });

    return result;
  }

  /**
   * Aprobación gerencial de una recepción con discrepancias (RF-08).
   */
  async approveDiscrepantReceipt(
    actor: AuthenticatedUser,
    goodsReceiptId: string,
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const receipt = await this.prisma.goodsReceipt.findUnique({
      where: { id: goodsReceiptId },
    });

    if (!receipt) {
      return err(domainError('NOT_FOUND', 'Recepción de mercancía no encontrada.', 404));
    }

    if (receipt.status !== GoodsReceiptStatus.CON_DISCREPANCIA) {
      return err(
        domainError(
          'CONFLICT',
          `La recepción ${receipt.receiptNumber} está en estado ${receipt.status}.`,
          409,
        ),
      );
    }

    return this.uow.runInTransaction<Result<Record<string, unknown>, DomainError>>(
      async (tx) => {
        await tx.goodsReceipt.update({
          where: { id: receipt.id },
          data: {
            status: GoodsReceiptStatus.APROBADA,
            approvedBy: actor.userId,
          },
        });

        // Habilitar seriales en cuarentena de aprobación
        await tx.productSerial.updateMany({
          where: { goodsReceiptId: receipt.id, status: 'PENDING_APPROVAL' },
          data: { status: 'IN_STOCK' },
        });

        return this.postApprovedReceiptInTx(tx, receipt.id, actor, ipAddress);
      },
    );
  }

  /**
   * Ejecuta el ingreso real al Kardex valorizado (CPP), alerta de erosión de margen,
   * actualización de la OC y causación automática en Cuentas por Pagar (CxP).
   */
  private async postApprovedReceiptInTx(
    tx: TransactionClient,
    goodsReceiptId: string,
    actor: AuthenticatedUser,
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const receipt = await tx.goodsReceipt.findUniqueOrThrow({
      where: { id: goodsReceiptId },
      include: {
        purchaseOrder: {
          include: {
            supplier: true,
            items: true,
          },
        },
        items: {
          include: {
            product: { include: { category: true, taxRule: true } },
          },
        },
      },
    });

    const poItemMap = new Map(
      receipt.purchaseOrder.items.map((i) => [i.productId, i]),
    );

    const marginWarnings: MarginErosionWarning[] = [];
    let payableSubtotal = new Decimal(0);
    let payableTax = new Decimal(0);

    for (const item of receipt.items) {
      const counted = new Decimal(item.countedQtyInBase.toString());
      const landedUnitCost = new Decimal(item.landedUnitCost.toString());

      if (counted.gt(0)) {
        const entryRes = await this.ledger.applyEntry(tx, {
          productId: item.productId,
          warehouseId: receipt.warehouseId,
          quantityInBase: counted,
          unitCost: landedUnitCost,
          movementType: KardexMovementType.COMPRA_RECEPCION,
          documentType: 'GOODS_RECEIPT',
          documentId: receipt.id,
          documentNumber: receipt.receiptNumber,
          userId: actor.userId,
          recalculateCpp: true,
          notes: `Recepción OC ${receipt.purchaseOrder.orderNumber}`,
        });

        if (entryRes.isErr) {
          return err(entryRes.error);
        }

        // Alerta de erosión de margen mínimo (RF-08)
        const salePrice = new Decimal(item.product.baseSalePrice.toString());
        const minMargin = new Decimal(
          (
            item.product.minMarginPercent ?? item.product.category.minMarginPercent
          ).toString(),
        );
        const newAvgCost = entryRes.value.newAverageCost;

        if (salePrice.gt(0)) {
          const resultingMargin = salePrice
            .minus(newAvgCost)
            .dividedBy(salePrice)
            .times(100);

          if (resultingMargin.lt(minMargin)) {
            const divisor = new Decimal(1).minus(minMargin.dividedBy(100));
            const suggestedPrice = divisor.gt(0)
              ? newAvgCost.dividedBy(divisor)
              : newAvgCost.times(1.2);

            const warning: MarginErosionWarning = {
              productId: item.productId,
              sku: item.product.sku,
              newAverageCost: newAvgCost.toFixed(4),
              currentSalePrice: salePrice.toFixed(4),
              resultingMarginPct: resultingMargin.toFixed(2),
              minMarginPct: minMargin.toFixed(2),
              suggestedSalePrice: suggestedPrice.toFixed(2),
            };
            marginWarnings.push(warning);

            await tx.outboxEvent.create({
              data: {
                eventType: 'MARGIN_EROSION_ALERT',
                aggregateId: item.productId,
                payload: warning as unknown as Record<string, string>,
              },
            });
          }
        }

        // Acumular causación de CxP según factura y tasa de IVA del producto
        const poItem = poItemMap.get(item.productId);
        if (poItem) {
          const factor = new Decimal(poItem.factorToBase.toString());
          const receivedInOrderUom = counted.dividedBy(factor);
          const nextReceived = new Decimal(poItem.receivedQty.toString()).plus(
            receivedInOrderUom,
          );

          await tx.purchaseOrderItem.update({
            where: { id: poItem.id },
            data: { receivedQty: nextReceived.toFixed(4) },
          });

          const baseCostOnly = new Decimal(poItem.unitPrice.toString()).dividedBy(
            factor,
          );
          const lineSub = counted.times(baseCostOnly);
          const taxPct = item.product.taxRule.isRetention
            ? new Decimal(0)
            : new Decimal(item.product.taxRule.ratePercent.toString());
          payableSubtotal = payableSubtotal.plus(lineSub);
          payableTax = payableTax.plus(lineSub.times(taxPct).dividedBy(100));
        }
      }
    }

    // Actualizar estado global de la OC (PARCIALMENTE_RECIBIDA o RECIBIDA)
    const updatedPoItems = await tx.purchaseOrderItem.findMany({
      where: { purchaseOrderId: receipt.purchaseOrderId },
    });
    const allCompleted = updatedPoItems.every((i) =>
      new Decimal(i.receivedQty.toString()).gte(new Decimal(i.orderedQty.toString())),
    );
    const nextPoStatus = allCompleted
      ? PurchaseOrderStatus.RECIBIDA
      : PurchaseOrderStatus.PARCIALMENTE_RECIBIDA;

    await tx.purchaseOrder.update({
      where: { id: receipt.purchaseOrderId },
      data: { status: nextPoStatus },
    });

    // Causación automática en Cuentas por Pagar (CxP - RF-08 / RF-24)
    const totalPayable = payableSubtotal
      .plus(payableTax)
      .plus(new Decimal(receipt.freightCost.toString()))
      .plus(new Decimal(receipt.insuranceCost.toString()));

    const dueDate = new Date();
    dueDate.setDate(dueDate.getDate() + receipt.purchaseOrder.supplier.paymentTermDays);

    const accountPayable = await tx.accountPayable.create({
      data: {
        supplierId: receipt.purchaseOrder.supplierId,
        goodsReceiptId: receipt.id,
        supplierInvoiceNum: receipt.supplierInvoiceNum,
        originalAmount: totalPayable.toFixed(4),
        balanceAmount: totalPayable.toFixed(4),
        dueDate,
        status: 'PENDIENTE',
      },
    });

    await this.auditLogger.log(
      {
        userId: actor.userId,
        branchId: actor.branchId,
        ipAddress,
        module: 'PROCUREMENT',
        action: 'GOODS_RECEIPT_POSTED_TO_KARDEX_AND_AP',
        entityName: 'GoodsReceipt',
        entityId: receipt.id,
        afterData: {
          receiptNumber: receipt.receiptNumber,
          purchaseOrderStatus: nextPoStatus,
          accountPayableId: accountPayable.id,
          totalPayable: totalPayable.toFixed(4),
          marginWarningsCount: marginWarnings.length,
        },
      },
      tx,
    );

    return ok({
      id: receipt.id,
      receiptNumber: receipt.receiptNumber,
      status: GoodsReceiptStatus.APROBADA,
      purchaseOrderStatus: nextPoStatus,
      accountPayable: {
        id: accountPayable.id,
        supplierInvoiceNum: accountPayable.supplierInvoiceNum,
        amount: accountPayable.originalAmount.toString(),
        dueDate: accountPayable.dueDate.toISOString(),
      },
      marginWarnings,
    });
  }
}