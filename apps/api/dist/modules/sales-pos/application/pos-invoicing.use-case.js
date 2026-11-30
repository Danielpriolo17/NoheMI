"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var PosInvoicingUseCase_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.PosInvoicingUseCase = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const uuid_1 = require("uuid");
const ports_1 = require("../../../shared/application/ports");
const decimal_1 = require("../../../shared/domain/decimal");
const domain_error_1 = require("../../../shared/domain/domain-error");
const result_1 = require("../../../shared/domain/result");
const prisma_service_1 = require("../../../shared/infra/prisma.service");
const redis_service_1 = require("../../../shared/infra/redis.service");
const inventory_ledger_service_1 = require("../../inventory/application/inventory-ledger.service");
const kit_use_case_1 = require("../../inventory/application/kit.use-case");
const fiscal_sequence_service_1 = require("../../security/application/fiscal-sequence.service");
const supervisor_override_use_case_1 = require("../../security/application/supervisor-override.use-case");
const customer_pricing_use_case_1 = require("./customer-pricing.use-case");
let PosInvoicingUseCase = class PosInvoicingUseCase {
    static { PosInvoicingUseCase_1 = this; }
    prisma;
    redis;
    ledger;
    kitUseCase;
    fiscalSequence;
    overrideUseCase;
    customerPricing;
    uow;
    auditLogger;
    static CART_REMOVAL_ALERT_THRESHOLD = 5;
    constructor(prisma, redis, ledger, kitUseCase, fiscalSequence, overrideUseCase, customerPricing, uow, auditLogger) {
        this.prisma = prisma;
        this.redis = redis;
        this.ledger = ledger;
        this.kitUseCase = kitUseCase;
        this.fiscalSequence = fiscalSequence;
        this.overrideUseCase = overrideUseCase;
        this.customerPricing = customerPricing;
        this.uow = uow;
        this.auditLogger = auditLogger;
    }
    async createInvoice(actor, input, ipAddress) {
        const existingByKey = await this.prisma.invoice.findUnique({
            where: { idempotencyKey: input.idempotencyKey },
            include: { items: true, payments: true, dispatchOrders: true },
        });
        if (existingByKey) {
            return (0, result_1.ok)(this.serializeInvoice(existingByKey, true));
        }
        const now = new Date();
        const closedPeriod = await this.prisma.accountingPeriod.findUnique({
            where: {
                year_month: { year: now.getFullYear(), month: now.getMonth() + 1 },
            },
        });
        if (closedPeriod?.isClosed) {
            return (0, result_1.err)((0, domain_error_1.domainError)('PERIOD_CLOSED', `El periodo contable ${closedPeriod.year}-${String(closedPeriod.month).padStart(2, '0')} está cerrado.`, 409));
        }
        const [terminal, openShift, customer] = await Promise.all([
            this.prisma.posTerminal.findUnique({ where: { id: input.terminalId } }),
            this.prisma.cashShift.findFirst({
                where: {
                    terminalId: input.terminalId,
                    status: client_1.CashShiftStatus.ABIERTO,
                },
            }),
            this.prisma.customer.findUnique({ where: { id: input.customerId } }),
        ]);
        if (!terminal || !terminal.isActive) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Terminal POS no encontrada o inactiva.', 404));
        }
        if (!openShift) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CASH_SHIFT_REQUIRED', `No existe un turno de caja ABIERTO en la terminal ${terminal.code}. Debe abrir caja antes de facturar (RF-18).`, 409));
        }
        if (!customer || !customer.isActive) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Cliente no encontrado o inactivo.', 404));
        }
        const resolutionId = input.isContingency
            ? terminal.contingencyResolutionId
            : terminal.primaryResolutionId;
        if (!resolutionId) {
            return (0, result_1.err)((0, domain_error_1.domainError)('FISCAL_SEQUENCE_EXHAUSTED', input.isContingency
                ? `La terminal ${terminal.code} no tiene resolución de contingencia asignada (CB-01).`
                : `La terminal ${terminal.code} no tiene resolución fiscal principal asignada (RF-03).`, 422));
        }
        if (input.deliveryMode === client_1.InvoiceDeliveryMode.DESPACHO_DOMICILIO &&
            !input.deliveryAddress?.trim()) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'Las ventas con despacho a domicilio requieren dirección de obra/entrega.', 400));
        }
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
                return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'Todo medio de pago debe tener un monto mayor a cero.', 400));
            }
            if (pay.method === client_1.PaymentMethod.TRANSFERENCIA) {
                if (!pay.bankName?.trim() || !pay.referenceNumber?.trim()) {
                    return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'Los pagos por transferencia requieren banco origen y número de referencia único (RF-18).', 400));
                }
                const dupRef = await this.prisma.invoicePayment.findUnique({
                    where: { referenceNumber: pay.referenceNumber.trim() },
                });
                if (dupRef) {
                    return (0, result_1.err)((0, domain_error_1.domainError)('DUPLICATE_PAYMENT_REFERENCE', `El comprobante de transferencia '${pay.referenceNumber}' ya fue utilizado en otra factura (RF-18).`, 409));
                }
            }
        }
        const preparedLines = [];
        const lockPairs = [];
        let invoiceSubtotal = new decimal_1.Decimal(0);
        let invoiceDiscountTotal = new decimal_1.Decimal(0);
        let invoiceTaxTotal = new decimal_1.Decimal(0);
        let totalWeightKg = new decimal_1.Decimal(0);
        let totalVolumeM3 = new decimal_1.Decimal(0);
        let requiresDiscountOverride = false;
        for (const item of input.items) {
            const product = productMap.get(item.productId);
            if (!product) {
                return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', `Producto ${item.productId} no encontrado o inactivo.`, 404));
            }
            const warehouseId = item.warehouseId ?? terminal.defaultWarehouseId;
            const uomCode = item.uomCode.trim().toUpperCase();
            let factor = new decimal_1.Decimal(1);
            let overridePrice = null;
            let allowDecimals = product.baseUom.allowDecimals;
            if (uomCode !== product.baseUom.code) {
                const conv = product.unitConversions.find((c) => c.uom.code === uomCode);
                if (!conv || !conv.isSaleUnit) {
                    return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `La unidad '${uomCode}' no está habilitada para venta en SKU ${product.sku}.`, 400));
                }
                factor = new decimal_1.Decimal(conv.factorToBase.toString());
                overridePrice = conv.overridePrice
                    ? new decimal_1.Decimal(conv.overridePrice.toString())
                    : null;
                allowDecimals = conv.uom.allowDecimals;
            }
            const qty = new decimal_1.Decimal(item.quantity);
            if (qty.lte(0) || (!allowDecimals && !qty.isInteger())) {
                return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `Cantidad inválida (${item.quantity}) para la unidad '${uomCode}' en SKU ${product.sku}.`, 400));
            }
            const qtyInBase = qty.times(factor);
            const serials = (item.serialNumbers ?? []).map((s) => s.trim()).filter(Boolean);
            if (product.requiresSerial) {
                if (!qtyInBase.isInteger() || serials.length !== qtyInBase.toNumber()) {
                    return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `El SKU seriado ${product.sku} requiere ${qtyInBase.toFixed(0)} número(s) de serie al facturar (RF-09).`, 400));
                }
            }
            const resolvedPrice = await this.customerPricing.resolveEffectivePrice({
                customerPriceListId: customer.priceListId,
                productId: product.id,
                baseSalePrice: new decimal_1.Decimal(product.baseSalePrice.toString()),
                factorToBase: factor,
                uomOverridePrice: overridePrice,
                quantityInBase: qtyInBase,
            });
            const discountPct = new decimal_1.Decimal(item.discountPercent ?? 0);
            if (discountPct.gt(resolvedPrice.maxDiscountPct) && discountPct.gt(0)) {
                requiresDiscountOverride = true;
            }
            const grossLine = qty.times(resolvedPrice.unitPriceInRequestedUom);
            const discountAmt = grossLine.times(discountPct).dividedBy(100);
            const netSub = grossLine.minus(discountAmt);
            const taxRate = product.taxRule.isRetention
                ? new decimal_1.Decimal(0)
                : new decimal_1.Decimal(product.taxRule.ratePercent.toString());
            const taxAmt = netSub.times(taxRate).dividedBy(100);
            const lineTotal = netSub.plus(taxAmt);
            invoiceSubtotal = invoiceSubtotal.plus(netSub);
            invoiceDiscountTotal = invoiceDiscountTotal.plus(discountAmt);
            invoiceTaxTotal = invoiceTaxTotal.plus(taxAmt);
            if (product.isKit) {
                for (const comp of product.kitComponents) {
                    lockPairs.push({ productId: comp.componentId, warehouseId });
                    const compQty = new decimal_1.Decimal(comp.quantityInBase.toString()).times(qtyInBase);
                    totalWeightKg = totalWeightKg.plus(new decimal_1.Decimal(comp.component.weightKg.toString()).times(compQty));
                    totalVolumeM3 = totalVolumeM3.plus(new decimal_1.Decimal(comp.component.volumeM3.toString()).times(compQty));
                }
            }
            else {
                lockPairs.push({ productId: product.id, warehouseId });
                totalWeightKg = totalWeightKg.plus(new decimal_1.Decimal(product.weightKg.toString()).times(qtyInBase));
                totalVolumeM3 = totalVolumeM3.plus(new decimal_1.Decimal(product.volumeM3.toString()).times(qtyInBase));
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
        const freightFee = new decimal_1.Decimal(input.freightFee ?? 0);
        const grandTotal = invoiceSubtotal.plus(invoiceTaxTotal).plus(freightFee);
        const totalPaid = input.payments.reduce((acc, p) => acc.plus(new decimal_1.Decimal(p.amount)), new decimal_1.Decimal(0));
        if (totalPaid.lt(grandTotal.minus(new decimal_1.Decimal('0.01')))) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `Pago insuficiente. Total factura: ${grandTotal.toFixed(2)}, pagado: ${totalPaid.toFixed(2)}.`, 400));
        }
        const creditAmount = input.payments
            .filter((p) => p.method === client_1.PaymentMethod.CREDITO_INTERNO)
            .reduce((acc, p) => acc.plus(new decimal_1.Decimal(p.amount)), new decimal_1.Decimal(0));
        const advanceUsed = input.payments
            .filter((p) => p.method === client_1.PaymentMethod.SALDO_A_FAVOR)
            .reduce((acc, p) => acc.plus(new decimal_1.Decimal(p.amount)), new decimal_1.Decimal(0));
        let creditSupervisorId = null;
        if (creditAmount.gt(0)) {
            const creditStatusRes = await this.customerPricing.evaluateCreditStatus(customer.id);
            if (creditStatusRes.isErr)
                return (0, result_1.err)(creditStatusRes.error);
            const status = creditStatusRes.value;
            const exceedsLimit = new decimal_1.Decimal(status.creditAvailable).lt(creditAmount);
            const blockedByOverdue = status.isBlockedForOverdue;
            if (blockedByOverdue || exceedsLimit) {
                if (input.isContingency) {
                    return (0, result_1.err)((0, domain_error_1.domainError)(blockedByOverdue ? 'CUSTOMER_OVERDUE_BLOCKED' : 'CREDIT_LIMIT_EXCEEDED', 'En modo contingencia (CB-01) el crédito está restringido a clientes sin mora y con cupo disponible.', 403));
                }
                if (!input.creditOverrideToken) {
                    return (0, result_1.err)((0, domain_error_1.domainError)(blockedByOverdue ? 'CUSTOMER_OVERDUE_BLOCKED' : 'CREDIT_LIMIT_EXCEEDED', blockedByOverdue
                        ? `Cliente ${customer.fullName} bloqueado por cartera vencida (${status.overdueAmount}). Requiere autorización de supervisor.`
                        : `Cupo de crédito insuficiente (disponible: ${status.creditAvailable}, requerido: ${creditAmount.toFixed(2)}). Requiere autorización de supervisor.`, 403, {
                        requiredOverrideAction: 'UNLOCK_OVERDUE_CREDIT',
                        creditStatus: status,
                    }));
                }
                const verifiedCredit = await this.overrideUseCase.verifyAndConsume({
                    overrideToken: input.creditOverrideToken,
                    expectedRequesterId: actor.userId,
                    expectedActionCode: 'UNLOCK_OVERDUE_CREDIT',
                    expectedReferenceId: input.overrideReferenceId ?? customer.id,
                });
                if (verifiedCredit.isErr)
                    return (0, result_1.err)(verifiedCredit.error);
                creditSupervisorId = verifiedCredit.value.approverId;
            }
        }
        if (advanceUsed.gt(0) &&
            new decimal_1.Decimal(customer.advanceBalance.toString()).lt(advanceUsed)) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `Saldo a favor insuficiente (disponible: ${customer.advanceBalance.toString()}).`, 400));
        }
        return this.uow.runInTransaction(async (tx) => {
            const lockedBalances = await this.ledger.lockBalancesInOrder(tx, lockPairs);
            let discountSupervisorId = null;
            for (const line of preparedLines) {
                let effectiveUnitCostInBase = new decimal_1.Decimal(0);
                if (line.product.isKit) {
                    for (const comp of line.product.kitComponents) {
                        const bal = lockedBalances.get(`${comp.componentId}:${line.warehouseId}`);
                        const compCost = new decimal_1.Decimal(bal?.averageCost ?? '0');
                        effectiveUnitCostInBase = effectiveUnitCostInBase.plus(compCost.times(new decimal_1.Decimal(comp.quantityInBase.toString())));
                    }
                }
                else {
                    const bal = lockedBalances.get(`${line.product.id}:${line.warehouseId}`);
                    effectiveUnitCostInBase = new decimal_1.Decimal(bal?.averageCost ?? '0');
                }
                const effectiveNetUnitPriceInBase = line.netLineSubtotal.dividedBy(line.soldQtyInBase);
                if (effectiveUnitCostInBase.gt(0) &&
                    effectiveNetUnitPriceInBase.lt(effectiveUnitCostInBase)) {
                    return (0, result_1.err)((0, domain_error_1.domainError)('BELOW_MINIMUM_MARGIN', `Venta bloqueada (CB-07): el precio neto de ${line.product.sku} está por debajo del costo vigente.`, 422, { productId: line.product.id, sku: line.product.sku }));
                }
                const minMarginPct = new decimal_1.Decimal((line.product.minMarginPercent ??
                    line.product.category.minMarginPercent).toString());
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
                    return (0, result_1.err)((0, domain_error_1.domainError)('BELOW_MINIMUM_MARGIN', 'El descuento aplicado supera el tope o vulnera el margen mínimo parametrizado. Requiere PIN de supervisor (EXTRAORDINARY_DISCOUNT).', 403, { requiredOverrideAction: 'EXTRAORDINARY_DISCOUNT' }));
                }
                const verifiedDisc = await this.overrideUseCase.verifyAndConsume({
                    overrideToken: input.discountOverrideToken,
                    expectedRequesterId: actor.userId,
                    expectedActionCode: 'EXTRAORDINARY_DISCOUNT',
                    expectedReferenceId: input.overrideReferenceId ?? input.idempotencyKey,
                });
                if (verifiedDisc.isErr)
                    return (0, result_1.err)(verifiedDisc.error);
                discountSupervisorId = verifiedDisc.value.approverId;
            }
            const seqRes = await this.fiscalSequence.allocateNext(tx, resolutionId);
            if (seqRes.isErr)
                return (0, result_1.err)(seqRes.error);
            const seq = seqRes.value;
            const isCustodySale = input.deliveryMode === client_1.InvoiceDeliveryMode.ENTREGA_PARCIAL_CUSTODIA;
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
                    status: input.isContingency || seq.isContingency
                        ? client_1.InvoiceStatus.CONTINGENCIA_PENDIENTE
                        : client_1.InvoiceStatus.EMITIDA_LOCAL,
                    subtotal: invoiceSubtotal.toFixed(4),
                    discountTotal: invoiceDiscountTotal.toFixed(4),
                    taxTotal: invoiceTaxTotal.toFixed(4),
                    grandTotal: grandTotal.toFixed(4),
                },
            });
            for (const line of preparedLines) {
                let unitCostSnapshot = new decimal_1.Decimal(0);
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
                    if (kitRes.isErr)
                        return (0, result_1.err)(kitRes.error);
                    const totalKitCost = kitRes.value.reduce((acc, k) => acc.plus(k.realUnitCost.times(k.quantityDeducted)), new decimal_1.Decimal(0));
                    unitCostSnapshot = totalKitCost.dividedBy(line.soldQtyInBase);
                }
                else {
                    const exitRes = await this.ledger.applyExit(tx, {
                        productId: line.product.id,
                        warehouseId: line.warehouseId,
                        quantityInBase: line.soldQtyInBase,
                        movementType: isCustodySale
                            ? client_1.KardexMovementType.VENTA_CUSTODIA_RESERVA
                            : client_1.KardexMovementType.VENTA_POS,
                        documentType: 'INVOICE',
                        documentId: invoice.id,
                        documentNumber: invoice.fullNumber,
                        userId: actor.userId,
                        moveToCustody: isCustodySale,
                        notes: isCustodySale
                            ? `Factura ${invoice.fullNumber} — Reserva en Custodia`
                            : `Factura POS ${invoice.fullNumber}`,
                    });
                    if (exitRes.isErr)
                        return (0, result_1.err)(exitRes.error);
                    unitCostSnapshot = exitRes.value.unitCostApplied;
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
                            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `Uno o más números de serie de ${line.product.sku} no están disponibles en la bodega seleccionada.`, 409));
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
                        deliveredQtyInBase: input.deliveryMode === client_1.InvoiceDeliveryMode.RETIRO_INMEDIATO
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
            for (const pay of input.payments) {
                await tx.invoicePayment.create({
                    data: {
                        invoiceId: invoice.id,
                        method: pay.method,
                        amount: new decimal_1.Decimal(pay.amount).toFixed(4),
                        bankName: pay.bankName?.trim() ?? null,
                        referenceNumber: pay.referenceNumber?.trim() ?? null,
                        treasuryConfirmed: pay.method !== client_1.PaymentMethod.TRANSFERENCIA,
                    },
                });
            }
            if (creditAmount.gt(0)) {
                const dueDate = new Date();
                dueDate.setDate(dueDate.getDate() + Math.max(customer.creditTermDays, 1));
                await tx.customer.update({
                    where: { id: customer.id },
                    data: {
                        creditUsed: new decimal_1.Decimal(customer.creditUsed.toString())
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
                        advanceBalance: new decimal_1.Decimal(customer.advanceBalance.toString())
                            .minus(advanceUsed)
                            .toFixed(4),
                    },
                });
            }
            if (input.quoteId) {
                await tx.quote.updateMany({
                    where: { id: input.quoteId },
                    data: { status: 'CONVERTIDA' },
                });
            }
            let dispatchOrder = null;
            if (!isCustodySale) {
                const gatePassToken = `GATE-${invoice.fullNumber}-${(0, uuid_1.v4)().slice(0, 8).toUpperCase()}`;
                dispatchOrder = await tx.dispatchOrder.create({
                    data: {
                        orderNumber: `DSP-${Date.now()}`,
                        invoiceId: invoice.id,
                        deliveryAddress: input.deliveryAddress?.trim() || 'RETIRO EN MOSTRADOR / PATIO',
                        zone: input.deliveryZone?.trim().toUpperCase() ?? 'MOSTRADOR',
                        totalWeightKg: totalWeightKg.toFixed(4),
                        totalVolumeM3: totalVolumeM3.toFixed(6),
                        freightFee: freightFee.toFixed(4),
                        status: client_1.DispatchStatus.PENDIENTE_ALISTAMIENTO,
                        gatePassToken,
                    },
                    select: { id: true, orderNumber: true, gatePassToken: true },
                });
            }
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
            await this.auditLogger.log({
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
            }, tx);
            const changeDue = decimal_1.Decimal.max(0, totalPaid.minus(grandTotal));
            return (0, result_1.ok)({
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
        });
    }
    async logCartItemRemoval(actor, input, ipAddress) {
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
        if (removalCount >= PosInvoicingUseCase_1.CART_REMOVAL_ALERT_THRESHOLD) {
            alertTriggered = true;
            await this.prisma.fraudAlert.create({
                data: {
                    ruleCode: 'CART_ITEM_REMOVAL_SPIKE',
                    severity: client_1.FraudSeverity.ALTA,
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
        return (0, result_1.ok)({
            recorded: true,
            shiftRemovalCount: removalCount,
            alertTriggered,
        });
    }
    async getInvoiceDetail(invoiceId) {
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
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Factura no encontrada.', 404));
        }
        return (0, result_1.ok)(this.serializeInvoice(invoice, false));
    }
    serializeInvoice(invoice, idempotentReplay) {
        return {
            ...invoice,
            consecutive: invoice.consecutive.toString(),
            idempotentReplay,
        };
    }
};
exports.PosInvoicingUseCase = PosInvoicingUseCase;
exports.PosInvoicingUseCase = PosInvoicingUseCase = PosInvoicingUseCase_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(7, (0, common_1.Inject)(ports_1.UNIT_OF_WORK_PORT)),
    __param(8, (0, common_1.Inject)(ports_1.AUDIT_LOGGER_PORT)),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        redis_service_1.RedisService,
        inventory_ledger_service_1.InventoryLedgerService,
        kit_use_case_1.KitUseCase,
        fiscal_sequence_service_1.FiscalSequenceService,
        supervisor_override_use_case_1.SupervisorOverrideUseCase,
        customer_pricing_use_case_1.CustomerPricingUseCase, Object, Object])
], PosInvoicingUseCase);
//# sourceMappingURL=pos-invoicing.use-case.js.map