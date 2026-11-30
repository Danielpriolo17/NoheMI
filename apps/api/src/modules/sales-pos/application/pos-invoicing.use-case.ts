import { Inject, Injectable } from '@nestjs/common';
import {
  CashShiftStatus,
  DispatchStatus,
  FraudSeverity,
  InvoiceDeliveryMode,
  InvoiceStatus,
  KardexMovementType,
  PaymentMethod,
} from '@prisma/client';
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
import { RedisService } from '../../../shared/infra/redis.service';
import { InventoryLedgerService } from '../../inventory/application/inventory-ledger.service';
import { KitUseCase } from '../../inventory/application/kit.use-case';
import { FiscalSequenceService } from '../../security/application/fiscal-sequence.service';
import { SupervisorOverrideUseCase } from '../../security/application/supervisor-override.use-case';
import { AuthenticatedUser } from '../../security/domain/auth.types';
import { CustomerPricingUseCase } from './customer-pricing.use-case';

export interface PosInvoiceItemInput {
  productId: string;
  warehouseId?: string; // Si no se envía, usa la bodega predeterminada de la terminal
  uomCode: string;
  quantity: number;
  discountPercent?: number;
  serialNumbers?: string[];
}

export interface PosPaymentInput {
  method: PaymentMethod;
  amount: number;
  bankName?: string;
  referenceNumber?: string;
}

export interface CreatePosInvoiceInput {
  idempotencyKey: string;
  terminalId: string;
  customerId: string;
  sellerId?: string;
  quoteId?: string;
  deliveryMode: InvoiceDeliveryMode;
  isContingency?: boolean; // CB-01 modo offline / contingencia fiscal
  deliveryAddress?: string;
  deliveryZone?: string;
  freightFee?: number;
  discountOverrideToken?: string; // PIN supervisor EXTRAORDINARY_DISCOUNT
  creditOverrideToken?: string;   // PIN supervisor UNLOCK_OVERDUE_CREDIT
  overrideReferenceId?: string;
  items: PosInvoiceItemInput[];
  payments: PosPaymentInput[];
}

@Injectable()
export class PosInvoicingUseCase {
  private static readonly CART_REMOVAL_ALERT_THRESHOLD = 5;

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly ledger: InventoryLedgerService,
    private readonly kitUseCase: KitUseCase,
    private readonly fiscalSequence: FiscalSequenceService,
    private readonly overrideUseCase: SupervisorOverrideUseCase,
    private readonly customerPricing: CustomerPricingUseCase,
    @Inject(UNIT_OF_WORK_PORT)
    private readonly uow: UnitOfWorkPort,
    @Inject(AUDIT_LOGGER_PORT)
    private readonly auditLogger: AuditLoggerPort,
  ) {}

  /**
   * Emite factura POS / Electrónica o de Contingencia en una única transacción ACID:
   * - Idempotencia para cola offline (CB-01)
   * - Turno de caja abierto obligatorio (RF-18)
   * - Bloqueo de periodo cerrado (RF-31)
   * - Bloqueo pesimista ordenado sobre inventario (CB-04) y prohibición de negativos (CB-02)
   * - Validación dura de margen mínimo sobre CPP (RF-12 / CB-07)
   * - Validación de cupo y mora en ventas a crédito (RF-12 / RF-23)
   * - Explosión de Kits en Kardex (RF-07) y seriales obligatorios (RF-09)
   * - Consecutivo fiscal sin saltos (RF-03)
   * - Creación automática de custodia (RF-15) u orden de despacho con QR único (RF-16)
   */
  async createInvoice(
    actor: AuthenticatedUser,
    input: CreatePosInvoiceInput,
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    // 1. Idempotencia estricta para reintentos de red / sincronización offline (CB-01)
    const existingByKey = await this.prisma.invoice.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
      include: { items: true, payments: true, dispatchOrders: true },
    });
    if (existingByKey) {
      return ok(this.serializeInvoice(existingByKey, true));
    }

    // 2. Verificar que el periodo contable actual esté abierto (RF-31)
    const now = new Date();
    const closedPeriod = await this.prisma.accountingPeriod.findUnique({
      where: {
        year_month: { year: now.getFullYear(), month: now.getMonth() + 1 },
      },
    });
    if (closedPeriod?.isClosed) {
      return err(
        domainError(
          'PERIOD_CLOSED',
          `El periodo contable ${closedPeriod.year}-${String(closedPeriod.month).padStart(2, '0')} está cerrado.`,
          409,
        ),
      );
    }

    // 3. Validar terminal POS, resoluciones y turno de caja ABIERTO (RF-04, RF-18)
    const [terminal, openShift, customer] = await Promise.all([
      this.prisma.posTerminal.findUnique({ where: { id: input.terminalId } }),
      this.prisma.cashShift.findFirst({
        where: {
          terminalId: input.terminalId,
          status: CashShiftStatus.ABIERTO,
        },
      }),
      this.prisma.customer.findUnique({ where: { id: input.customerId } }),
    ]);

    if (!terminal || !terminal.isActive) {
      return err(domainError('NOT_FOUND', 'Terminal POS no encontrada o inactiva.', 404));
    }
    if (!openShift) {
      return err(
        domainError(
          'CASH_SHIFT_REQUIRED',
          `No existe un turno de caja ABIERTO en la terminal ${terminal.code}. Debe abrir caja antes de facturar (RF-18).`,
          409,
        ),
      );
    }
    if (!customer || !customer.isActive) {
      return err(domainError('NOT_FOUND', 'Cliente no encontrado o inactivo.', 404));
    }

    const resolutionId = input.isContingency
      ? terminal.contingencyResolutionId
      : terminal.primaryResolutionId;

    if (!resolutionId) {
      return err(
        domainError(
          'FISCAL_SEQUENCE_EXHAUSTED',
          input.isContingency
            ? `La terminal ${terminal.code} no tiene resolución de contingencia asignada (CB-01).`
            : `La terminal ${terminal.code} no tiene resolución fiscal principal asignada (RF-03).`,
          422,
        ),
      );
    }

    if (
      input.deliveryMode === InvoiceDeliveryMode.DESPACHO_DOMICILIO &&
      !input.deliveryAddress?.trim()
    ) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          'Las ventas con despacho a domicilio requieren dirección de obra/entrega.',
          400,
        ),
      );
    }

    // 4. Precargar productos y validar medios de pago (referencias únicas en transferencia)
    const productIds = Array.from(new Set(input.items.map((i) => i.productId)));
    const products = await this.prisma.product.findMany({
      where: { id: { in: productIds }, isActive: true },
      include: {
        category: true,
        baseUom: true,
        taxRule: true,
        unitConversions: { include: { uom: true } },
        kitComponents: {
          include: {
            component: {
              select: { id: true, sku: true, weightKg: true, volumeM3: true },
            },
          },
        },
      },
    });
    const productMap = new Map(products.map((p) => [p.id, p]));

    for (const pay of input.payments) {
      if (pay.amount <= 0) {
        return err(
          domainError('VALIDATION_ERROR', 'Todo medio de pago debe tener un monto mayor a cero.', 400),
        );
      }
      if (pay.method === PaymentMethod.TRANSFERENCIA) {
        if (!pay.bankName?.trim() || !pay.referenceNumber?.trim()) {
          return err(
            domainError(
              'VALIDATION_ERROR',
              'Los pagos por transferencia requieren banco origen y número de referencia único (RF-18).',
              400,
            ),
          );
        }
        const dupRef = await this.prisma.invoicePayment.findUnique({
          where: { referenceNumber: pay.referenceNumber.trim() },
        });
        if (dupRef) {
          return err(
            domainError(
              'DUPLICATE_PAYMENT_REFERENCE',
              `El comprobante de transferencia '${pay.referenceNumber}' ya fue utilizado en otra factura (RF-18).`,
              409,
            ),
          );
        }
      }
    }

    // 5. Preparar conversión de UM, precios efectivos y pares (productId, warehouseId) para bloqueo ordenado
    const preparedLines: Array<{
      product: (typeof products)[number];
      warehouseId: string;
      uomCode: string;
      factorToBase: Decimal;
      soldQty: Decimal;
      soldQtyInBase: Decimal;
      unitPriceInReqUom: Decimal;
      unitPriceInBase: Decimal;
      discountPercent: Decimal;
      discountAmount: Decimal;
      netLineSubtotal: Decimal;
      taxRate: Decimal;
      taxAmount: Decimal;
      lineTotal: Decimal;
      serialNumbers: string[];
    }> = [];

    const lockPairs: Array<{ productId: string; warehouseId: string }> = [];
    let invoiceSubtotal = new Decimal(0);
    let invoiceDiscountTotal = new Decimal(0);
    let invoiceTaxTotal = new Decimal(0);
    let totalWeightKg = new Decimal(0);
    let totalVolumeM3 = new Decimal(0);
    let requiresDiscountOverride = false;

    for (const item of input.items) {
      const product = productMap.get(item.productId);
      if (!product) {
        return err(
          domainError('NOT_FOUND', `Producto ${item.productId} no encontrado o inactivo.`, 404),
        );
      }

      const warehouseId = item.warehouseId ?? terminal.defaultWarehouseId;
      const uomCode = item.uomCode.trim().toUpperCase();
      let factor = new Decimal(1);
      let overridePrice: Decimal | null = null;
      let allowDecimals = product.baseUom.allowDecimals;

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
        allowDecimals = conv.uom.allowDecimals;
      }

      const qty = new Decimal(item.quantity);
      if (qty.lte(0) || (!allowDecimals && !qty.isInteger())) {
        return err(
          domainError(
            'VALIDATION_ERROR',
            `Cantidad inválida (${item.quantity}) para la unidad '${uomCode}' en SKU ${product.sku}.`,
            400,
          ),
        );
      }

      const qtyInBase = qty.times(factor);
      const serials = (item.serialNumbers ?? []).map((s) => s.trim()).filter(Boolean);
      if (product.requiresSerial) {
        if (!qtyInBase.isInteger() || serials.length !== qtyInBase.toNumber()) {
          return err(
            domainError(
              'VALIDATION_ERROR',
              `El SKU seriado ${product.sku} requiere ${qtyInBase.toFixed(0)} número(s) de serie al facturar (RF-09).`,
              400,
            ),
          );
        }
      }

      const resolvedPrice = await this.customerPricing.resolveEffectivePrice({
        customerPriceListId: customer.priceListId,
        productId: product.id,
        baseSalePrice: new Decimal(product.baseSalePrice.toString()),
        factorToBase: factor,
        uomOverridePrice: overridePrice,
        quantityInBase: qtyInBase,
      });

      const discountPct = new Decimal(item.discountPercent ?? 0);
      if (discountPct.gt(resolvedPrice.maxDiscountPct) && discountPct.gt(0)) {
        requiresDiscountOverride = true;
      }

      const grossLine = qty.times(resolvedPrice.unitPriceInRequestedUom);
      const discountAmt = grossLine.times(discountPct).dividedBy(100);
      const netSub = grossLine.minus(discountAmt);
      const taxRate = product.taxRule.isRetention
        ? new Decimal(0)
        : new Decimal(product.taxRule.ratePercent.toString());
      const taxAmt = netSub.times(taxRate).dividedBy(100);
      const lineTotal = netSub.plus(taxAmt);

      invoiceSubtotal = invoiceSubtotal.plus(netSub);
      invoiceDiscountTotal = invoiceDiscountTotal.plus(discountAmt);
      invoiceTaxTotal = invoiceTaxTotal.plus(taxAmt);

      if (product.isKit) {
        for (const comp of product.kitComponents) {
          lockPairs.push({ productId: comp.componentId, warehouseId });
          const compQty = new Decimal(comp.quantityInBase.toString()).times(qtyInBase);
          totalWeightKg = totalWeightKg.plus(
            new Decimal(comp.component.weightKg.toString()).times(compQty),
          );
          totalVolumeM3 = totalVolumeM3.plus(
            new Decimal(comp.component.volumeM3.toString()).times(compQty),
          );
        }
      } else {
        lockPairs.push({ productId: product.id, warehouseId });
        totalWeightKg = totalWeightKg.plus(
          new Decimal(product.weightKg.toString()).times(qtyInBase),
        );
        totalVolumeM3 = totalVolumeM3.plus(
          new Decimal(product.volumeM3.toString()).times(qtyInBase),
        );
      }

      preparedLines.push({
        product,
        warehouseId,
        uomCode,
        factorToBase: factor,
        soldQty: qty,
        soldQtyInBase: qtyInBase,
        unitPriceInReqUom: resolvedPrice.unitPriceInRequestedUom,
        unitPriceInBase: resolvedPrice.unitPriceInBase,
        discountPercent: discountPct,
        discountAmount: discountAmt,
        netLineSubtotal: netSub,
        taxRate,
        taxAmount: taxAmt,
        lineTotal,
        serialNumbers: serials,
      });
    }

    const freightFee = new Decimal(input.freightFee ?? 0);
    const grandTotal = invoiceSubtotal.plus(invoiceTaxTotal).plus(freightFee);

    // 6. Validar cuadre de pagos mixtos y cupo de crédito / mora / saldo a favor
    const totalPaid = input.payments.reduce(
      (acc, p) => acc.plus(new Decimal(p.amount)),
      new Decimal(0),
    );
    if (totalPaid.lt(grandTotal.minus(new Decimal('0.01')))) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          `Pago insuficiente. Total factura: ${grandTotal.toFixed(2)}, pagado: ${totalPaid.toFixed(2)}.`,
          400,
        ),
      );
    }

    const creditAmount = input.payments
      .filter((p) => p.method === PaymentMethod.CREDITO_INTERNO)
      .reduce((acc, p) => acc.plus(new Decimal(p.amount)), new Decimal(0));

    const advanceUsed = input.payments
      .filter((p) => p.method === PaymentMethod.SALDO_A_FAVOR)
      .reduce((acc, p) => acc.plus(new Decimal(p.amount)), new Decimal(0));

    let creditSupervisorId: string | null = null;
    if (creditAmount.gt(0)) {
      const creditStatusRes = await this.customerPricing.evaluateCreditStatus(
        customer.id,
      );
      if (creditStatusRes.isErr) return err(creditStatusRes.error);
      const status = creditStatusRes.value;

      const exceedsLimit = new Decimal(status.creditAvailable).lt(creditAmount);
      const blockedByOverdue = status.isBlockedForOverdue;

      if (blockedByOverdue || exceedsLimit) {
        // En contingencia offline (CB-01) no se permite liberar crédito moroso o sin cupo
        if (input.isContingency) {
          return err(
            domainError(
              blockedByOverdue ? 'CUSTOMER_OVERDUE_BLOCKED' : 'CREDIT_LIMIT_EXCEEDED',
              'En modo contingencia (CB-01) el crédito está restringido a clientes sin mora y con cupo disponible.',
              403,
            ),
          );
        }

        if (!input.creditOverrideToken) {
          return err(
            domainError(
              blockedByOverdue ? 'CUSTOMER_OVERDUE_BLOCKED' : 'CREDIT_LIMIT_EXCEEDED',
              blockedByOverdue
                ? `Cliente ${customer.fullName} bloqueado por cartera vencida (${status.overdueAmount}). Requiere autorización de supervisor.`
                : `Cupo de crédito insuficiente (disponible: ${status.creditAvailable}, requerido: ${creditAmount.toFixed(2)}). Requiere autorización de supervisor.`,
              403,
              {
                requiredOverrideAction: 'UNLOCK_OVERDUE_CREDIT',
                creditStatus: status,
              },
            ),
          );
        }

        const verifiedCredit = await this.overrideUseCase.verifyAndConsume({
          overrideToken: input.creditOverrideToken,
          expectedRequesterId: actor.userId,
          expectedActionCode: 'UNLOCK_OVERDUE_CREDIT',
          expectedReferenceId: input.overrideReferenceId ?? customer.id,
        });
        if (verifiedCredit.isErr) return err(verifiedCredit.error);
        creditSupervisorId = verifiedCredit.value.approverId;
      }
    }

    if (
      advanceUsed.gt(0) &&
      new Decimal(customer.advanceBalance.toString()).lt(advanceUsed)
    ) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          `Saldo a favor insuficiente (disponible: ${customer.advanceBalance.toString()}).`,
          400,
        ),
      );
    }

    // 7. TRANSACCIÓN ACID PRINCIPAL (Concurrencia CB-04 + Margen + Consecutivo + Kardex + CxC + Despacho)
    return this.uow.runInTransaction<Result<Record<string, unknown>, DomainError>>(
      async (tx) => {
        // 7.1 Bloqueo pesimista ordenado sobre todas las filas de inventario involucradas (CB-04)
        const lockedBalances = await this.ledger.lockBalancesInOrder(tx, lockPairs);

        // 7.2 Validar margen mínimo real sobre CPP vigente (RF-12 / CB-07 barrera 4)
        let discountSupervisorId: string | null = null;
        for (const line of preparedLines) {
          let effectiveUnitCostInBase = new Decimal(0);

          if (line.product.isKit) {
            for (const comp of line.product.kitComponents) {
              const bal = lockedBalances.get(`${comp.componentId}:${line.warehouseId}`);
              const compCost = new Decimal(bal?.averageCost ?? '0');
              effectiveUnitCostInBase = effectiveUnitCostInBase.plus(
                compCost.times(new Decimal(comp.quantityInBase.toString())),
              );
            }
          } else {
            const bal = lockedBalances.get(`${line.product.id}:${line.warehouseId}`);
            effectiveUnitCostInBase = new Decimal(bal?.averageCost ?? '0');
          }

          const effectiveNetUnitPriceInBase = line.netLineSubtotal.dividedBy(
            line.soldQtyInBase,
          );

          // Barrera 4 CB-07: nunca vender por debajo del costo real
          if (
            effectiveUnitCostInBase.gt(0) &&
            effectiveNetUnitPriceInBase.lt(effectiveUnitCostInBase)
          ) {
            return err(
              domainError(
                'BELOW_MINIMUM_MARGIN',
                `Venta bloqueada (CB-07): el precio neto de ${line.product.sku} está por debajo del costo vigente.`,
                422,
                { productId: line.product.id, sku: line.product.sku },
              ),
            );
          }

          const minMarginPct = new Decimal(
            (
              line.product.minMarginPercent ??
              line.product.category.minMarginPercent
            ).toString(),
          );
          if (effectiveUnitCostInBase.gt(0) && effectiveNetUnitPriceInBase.gt(0)) {
            const actualMarginPct = effectiveNetUnitPriceInBase
              .minus(effectiveUnitCostInBase)
              .dividedBy(effectiveNetUnitPriceInBase)
              .times(100);

            if (actualMarginPct.lt(minMarginPct)) {
              requiresDiscountOverride = true;
            }
          }
        }

        if (requiresDiscountOverride) {
          if (!input.discountOverrideToken) {
            return err(
              domainError(
                'BELOW_MINIMUM_MARGIN',
                'El descuento aplicado supera el tope o vulnera el margen mínimo parametrizado. Requiere PIN de supervisor (EXTRAORDINARY_DISCOUNT).',
                403,
                { requiredOverrideAction: 'EXTRAORDINARY_DISCOUNT' },
              ),
            );
          }

          const verifiedDisc = await this.overrideUseCase.verifyAndConsume({
            overrideToken: input.discountOverrideToken,
            expectedRequesterId: actor.userId,
            expectedActionCode: 'EXTRAORDINARY_DISCOUNT',
            expectedReferenceId: input.overrideReferenceId ?? input.idempotencyKey,
          });
          if (verifiedDisc.isErr) return err(verifiedDisc.error);
          discountSupervisorId = verifiedDisc.value.approverId;
        }

        // 7.3 Reservar consecutivo fiscal SIN SALTOS (RF-03)
        const seqRes = await this.fiscalSequence.allocateNext(tx, resolutionId);
        if (seqRes.isErr) return err(seqRes.error);
        const seq = seqRes.value;

        const isCustodySale =
          input.deliveryMode === InvoiceDeliveryMode.ENTREGA_PARCIAL_CUSTODIA;

        // 7.4 Crear cabecera de factura
        const invoice = await tx.invoice.create({
          data: {
            idempotencyKey: input.idempotencyKey,
            branchId: terminal.branchId,
            terminalId: terminal.id,
            cashShiftId: openShift.id,
            customerId: customer.id,
            sellerId: input.sellerId ?? actor.userId,
            cashierId: actor.userId,
            prefix: seq.prefix,
            consecutive: seq.consecutive,
            fullNumber: seq.fullNumber,
            isContingency: Boolean(input.isContingency || seq.isContingency),
            deliveryMode: input.deliveryMode,
            status:
              input.isContingency || seq.isContingency
                ? InvoiceStatus.CONTINGENCIA_PENDIENTE
                : InvoiceStatus.EMITIDA_LOCAL,
            subtotal: invoiceSubtotal.toFixed(4),
            discountTotal: invoiceDiscountTotal.toFixed(4),
            taxTotal: invoiceTaxTotal.toFixed(4),
            grandTotal: grandTotal.toFixed(4),
          },
        });

        // 7.5 Descontar Kardex (normal, custodia o explosión de Kit) y crear líneas + seriales
        for (const line of preparedLines) {
          let unitCostSnapshot = new Decimal(0);

          if (line.product.isKit) {
            const kitRes = await this.kitUseCase.explodeKitInTransaction(tx, {
              kitProductId: line.product.id,
              warehouseId: line.warehouseId,
              kitsSold: line.soldQtyInBase,
              totalKitSaleRevenue: line.netLineSubtotal,
              documentType: 'INVOICE',
              documentId: invoice.id,
              documentNumber: invoice.fullNumber,
              userId: actor.userId,
              moveToCustody: isCustodySale,
            });
            if (kitRes.isErr) return err(kitRes.error);

            const totalKitCost = kitRes.value.reduce(
              (acc, k) => acc.plus(k.realUnitCost.times(k.quantityDeducted)),
              new Decimal(0),
            );
            unitCostSnapshot = totalKitCost.dividedBy(line.soldQtyInBase);
          } else {
            const exitRes = await this.ledger.applyExit(tx, {
              productId: line.product.id,
              warehouseId: line.warehouseId,
              quantityInBase: line.soldQtyInBase,
              movementType: isCustodySale
                ? KardexMovementType.VENTA_CUSTODIA_RESERVA
                : KardexMovementType.VENTA_POS,
              documentType: 'INVOICE',
              documentId: invoice.id,
              documentNumber: invoice.fullNumber,
              userId: actor.userId,
              moveToCustody: isCustodySale,
              notes: isCustodySale
                ? `Factura ${invoice.fullNumber} — Reserva en Custodia`
                : `Factura POS ${invoice.fullNumber}`,
            });
            if (exitRes.isErr) return err(exitRes.error);
            unitCostSnapshot = exitRes.value.unitCostApplied;

            // Validar y vincular seriales en maquinaria (RF-09)
            if (line.serialNumbers.length > 0) {
              const foundSerials = await tx.productSerial.findMany({
                where: {
                  productId: line.product.id,
                  warehouseId: line.warehouseId,
                  serialNumber: { in: line.serialNumbers },
                  status: 'IN_STOCK',
                },
              });
              if (foundSerials.length !== line.serialNumbers.length) {
                return err(
                  domainError(
                    'VALIDATION_ERROR',
                    `Uno o más números de serie de ${line.product.sku} no están disponibles en la bodega seleccionada.`,
                    409,
                  ),
                );
              }
              await tx.productSerial.updateMany({
                where: { id: { in: foundSerials.map((s) => s.id) } },
                data: { status: 'SOLD', invoiceId: invoice.id },
              });
            }
          }

          await tx.invoiceItem.create({
            data: {
              invoiceId: invoice.id,
              productId: line.product.id,
              warehouseId: line.warehouseId,
              uomCode: line.uomCode,
              factorToBase: line.factorToBase.toFixed(6),
              soldQty: line.soldQty.toFixed(4),
              soldQtyInBase: line.soldQtyInBase.toFixed(4),
              deliveredQtyInBase:
                input.deliveryMode === InvoiceDeliveryMode.RETIRO_INMEDIATO
                  ? line.soldQtyInBase.toFixed(4)
                  : '0.0000',
              custodyPendingInBase: isCustodySale
                ? line.soldQtyInBase.toFixed(4)
                : '0.0000',
              unitPrice: line.unitPriceInReqUom.toFixed(4),
              discountAmount: line.discountAmount.toFixed(4),
              taxRate: line.taxRate.toFixed(4),
              taxAmount: line.taxAmount.toFixed(4),
              unitCostSnapshot: unitCostSnapshot.toFixed(4),
              lineTotal: line.lineTotal.toFixed(4),
            },
          });
        }

        // 7.6 Registrar pagos mixtos (RF-18)
        for (const pay of input.payments) {
          await tx.invoicePayment.create({
            data: {
              invoiceId: invoice.id,
              method: pay.method,
              amount: new Decimal(pay.amount).toFixed(4),
              bankName: pay.bankName?.trim() ?? null,
              referenceNumber: pay.referenceNumber?.trim() ?? null,
              treasuryConfirmed: pay.method !== PaymentMethod.TRANSFERENCIA,
            },
          });
        }

        // 7.7 Impactar CxC y cupo si hubo crédito interno; descontar saldo a favor si aplicó
        if (creditAmount.gt(0)) {
          const dueDate = new Date();
          dueDate.setDate(dueDate.getDate() + Math.max(customer.creditTermDays, 1));

          await tx.customer.update({
            where: { id: customer.id },
            data: {
              creditUsed: new Decimal(customer.creditUsed.toString())
                .plus(creditAmount)
                .toFixed(4),
            },
          });

          await tx.accountReceivable.create({
            data: {
              invoiceId: invoice.id,
              customerId: customer.id,
              originalAmount: creditAmount.toFixed(4),
              balanceAmount: creditAmount.toFixed(4),
              dueDate,
              status: 'PENDIENTE',
            },
          });
        }

        if (advanceUsed.gt(0)) {
          await tx.customer.update({
            where: { id: customer.id },
            data: {
              advanceBalance: new Decimal(customer.advanceBalance.toString())
                .minus(advanceUsed)
                .toFixed(4),
            },
          });
        }

        // 7.8 Marcar cotización/preventa origen como CONVERTIDA (RF-13)
        if (input.quoteId) {
          await tx.quote.updateMany({
            where: { id: input.quoteId },
            data: { status: 'CONVERTIDA' },
          });
        }

        // 7.9 Generar orden de despacho con QR único de portería si es retiro o domicilio (RF-14, RF-16, CB-07)
        let dispatchOrder: { id: string; orderNumber: string; gatePassToken: string } | null =
          null;
        if (!isCustodySale) {
          const gatePassToken = `GATE-${invoice.fullNumber}-${uuidv4().slice(0, 8).toUpperCase()}`;
          dispatchOrder = await tx.dispatchOrder.create({
            data: {
              orderNumber: `DSP-${Date.now()}`,
              invoiceId: invoice.id,
              deliveryAddress:
                input.deliveryAddress?.trim() || 'RETIRO EN MOSTRADOR / PATIO',
              zone: input.deliveryZone?.trim().toUpperCase() ?? 'MOSTRADOR',
              totalWeightKg: totalWeightKg.toFixed(4),
              totalVolumeM3: totalVolumeM3.toFixed(6),
              freightFee: freightFee.toFixed(4),
              status: DispatchStatus.PENDIENTE_ALISTAMIENTO,
              gatePassToken,
            },
            select: { id: true, orderNumber: true, gatePassToken: true },
          });
        }

        // 7.10 Outbox para transmisión electrónica DIAN o cola de contingencia (CB-01)
        await tx.outboxEvent.create({
          data: {
            eventType: invoice.isContingency
              ? 'INVOICE_CONTINGENCY_QUEUED'
              : 'INVOICE_READY_FOR_DIAN',
            aggregateId: invoice.id,
            payload: {
              invoiceId: invoice.id,
              fullNumber: invoice.fullNumber,
              grandTotal: grandTotal.toFixed(4),
              isContingency: invoice.isContingency,
            },
          },
        });

        await this.auditLogger.log(
          {
            userId: actor.userId,
            supervisorId: discountSupervisorId ?? creditSupervisorId,
            branchId: terminal.branchId,
            terminalId: terminal.id,
            ipAddress,
            module: 'SALES_POS',
            action: invoice.isContingency
              ? 'INVOICE_ISSUED_CONTINGENCY'
              : 'INVOICE_ISSUED',
            entityName: 'Invoice',
            entityId: invoice.id,
            afterData: {
              fullNumber: invoice.fullNumber,
              grandTotal: grandTotal.toFixed(4),
              deliveryMode: invoice.deliveryMode,
              gatePassToken: dispatchOrder?.gatePassToken ?? null,
            },
          },
          tx,
        );

        const changeDue = Decimal.max(0, totalPaid.minus(grandTotal));

        return ok({
          id: invoice.id,
          fullNumber: invoice.fullNumber,
          prefix: invoice.prefix,
          consecutive: invoice.consecutive.toString(),
          status: invoice.status,
          isContingency: invoice.isContingency,
          deliveryMode: invoice.deliveryMode,
          subtotal: invoiceSubtotal.toFixed(4),
          discountTotal: invoiceDiscountTotal.toFixed(4),
          taxTotal: invoiceTaxTotal.toFixed(4),
          freightFee: freightFee.toFixed(4),
          grandTotal: grandTotal.toFixed(4),
          totalPaid: totalPaid.toFixed(4),
          changeDue: changeDue.toFixed(4),
          dispatchOrder,
          fiscalWarnings: seq.warnings,
          idempotentReplay: false,
        });
      },
    );
  }

  /**
   * Barrera Antifraude 5 (CB-07 / RF-30):
   * Registra cada eliminación de un ítem escaneado del carrito antes de facturar.
   * Si el cajero supera el umbral en el mismo turno, dispara una alerta gerencial automática.
   */
  async logCartItemRemoval(
    actor: AuthenticatedUser,
    input: {
      terminalId: string;
      cashShiftId: string;
      productId: string;
      sku: string;
      quantity: number;
      unitPrice: number;
      reason?: string;
    },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    await this.auditLogger.log({
      userId: actor.userId,
      branchId: actor.branchId,
      terminalId: input.terminalId,
      ipAddress,
      module: 'SALES_POS',
      action: 'POS_CART_ITEM_REMOVED',
      entityName: 'CashShift',
      entityId: input.cashShiftId,
      metadata: {
        productId: input.productId,
        sku: input.sku,
        quantity: input.quantity,
        unitPrice: input.unitPrice,
        reason: input.reason ?? 'Sin motivo',
      },
    });

    const redisKey = `nohemi:cart_removals:${input.cashShiftId}`;
    const removalCount = await this.redis.client.incr(redisKey);
    if (removalCount === 1) {
      await this.redis.client.expire(redisKey, 60 * 60 * 24);
    }

    let alertTriggered = false;
    if (removalCount >= PosInvoicingUseCase.CART_REMOVAL_ALERT_THRESHOLD) {
      alertTriggered = true;
      await this.prisma.fraudAlert.create({
        data: {
          ruleCode: 'CART_ITEM_REMOVAL_SPIKE',
          severity: FraudSeverity.ALTA,
          branchId: actor.branchId,
          userId: actor.userId,
          description: `Bandera roja CB-07: el cajero ${actor.username} eliminó ${removalCount} ítems escaneados del carrito durante el turno ${input.cashShiftId}.`,
          payload: {
            cashShiftId: input.cashShiftId,
            terminalId: input.terminalId,
            removalCount,
            lastRemovedSku: input.sku,
          },
        },
      });
    }

    return ok({
      recorded: true,
      shiftRemovalCount: removalCount,
      alertTriggered,
    });
  }

  async getInvoiceDetail(
    invoiceId: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const invoice = await this.prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        customer: { select: { id: true, taxId: true, fullName: true, segment: true } },
        seller: { select: { id: true, username: true, fullName: true } },
        cashier: { select: { id: true, username: true, fullName: true } },
        items: {
          include: { product: { select: { id: true, sku: true, name: true } } },
        },
        payments: true,
        dispatchOrders: true,
        custodyVouchers: { include: { items: true } },
        creditNotes: { include: { items: true } },
      },
    });

    if (!invoice) {
      return err(domainError('NOT_FOUND', 'Factura no encontrada.', 404));
    }

    return ok(this.serializeInvoice(invoice, false));
  }

  private serializeInvoice(
    invoice: { consecutive: bigint } & Record<string, unknown>,
    idempotentReplay: boolean,
  ): Record<string, unknown> {
    return {
      ...invoice,
      consecutive: invoice.consecutive.toString(),
      idempotentReplay,
    };
  }
}