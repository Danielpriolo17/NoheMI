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
Object.defineProperty(exports, "__esModule", { value: true });
exports.QuotesPresalesUseCase = void 0;
const common_1 = require("@nestjs/common");
const ports_1 = require("../../../shared/application/ports");
const decimal_1 = require("../../../shared/domain/decimal");
const domain_error_1 = require("../../../shared/domain/domain-error");
const result_1 = require("../../../shared/domain/result");
const prisma_service_1 = require("../../../shared/infra/prisma.service");
const customer_pricing_use_case_1 = require("./customer-pricing.use-case");
let QuotesPresalesUseCase = class QuotesPresalesUseCase {
    prisma;
    pricing;
    auditLogger;
    constructor(prisma, pricing, auditLogger) {
        this.prisma = prisma;
        this.pricing = pricing;
        this.auditLogger = auditLogger;
    }
    async createQuoteOrPresale(actor, input, ipAddress) {
        const customer = await this.prisma.customer.findUnique({
            where: { id: input.customerId },
        });
        if (!customer || !customer.isActive) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Cliente no encontrado o inactivo.', 404));
        }
        const liquidated = await this.liquidateLines(customer.priceListId, input.items);
        if (liquidated.isErr)
            return (0, result_1.err)(liquidated.error);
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
                itemsJson: liquidated.value.lines,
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
        return (0, result_1.ok)({
            ...quote,
            barcodeToken: quote.quoteNumber,
            subtotal: liquidated.value.subtotal.toFixed(4),
            taxTotal: liquidated.value.taxTotal.toFixed(4),
            grandTotal: liquidated.value.grandTotal.toFixed(4),
        });
    }
    async loadForPosCheckout(quoteNumber) {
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
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', `Cotización o preventa '${quoteNumber}' no encontrada.`, 404));
        }
        if (quote.status === 'CONVERTIDA' || quote.status === 'CANCELADA') {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', `El documento ${quote.quoteNumber} ya está en estado ${quote.status}.`, 409));
        }
        const storedLines = quote.itemsJson;
        const isExpired = quote.validUntil < new Date();
        if (!isExpired) {
            return (0, result_1.ok)({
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
        const recalculated = await this.liquidateLines(quote.customer.priceListId, storedLines.map((l) => ({
            productId: l.productId,
            warehouseId: l.warehouseId,
            uomCode: l.uomCode,
            quantity: Number(l.quantity),
            discountPercent: Number(l.discountPercent),
        })));
        if (recalculated.isErr)
            return (0, result_1.err)(recalculated.error);
        await this.prisma.quote.update({
            where: { id: quote.id },
            data: {
                status: 'VENCIDA',
                total: recalculated.value.grandTotal.toFixed(4),
                itemsJson: recalculated.value.lines,
            },
        });
        return (0, result_1.ok)({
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
    async liquidateLines(priceListId, items) {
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
        const lines = [];
        let subtotal = new decimal_1.Decimal(0);
        let taxTotal = new decimal_1.Decimal(0);
        for (const item of items) {
            const product = prodMap.get(item.productId);
            if (!product) {
                return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', `Producto ${item.productId} no encontrado o inactivo.`, 404));
            }
            const uomCode = item.uomCode.trim().toUpperCase();
            let factor = new decimal_1.Decimal(1);
            let overridePrice = null;
            if (uomCode !== product.baseUom.code) {
                const conv = product.unitConversions.find((c) => c.uom.code === uomCode);
                if (!conv || !conv.isSaleUnit) {
                    return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `La unidad '${uomCode}' no está habilitada para venta en SKU ${product.sku}.`, 400));
                }
                factor = new decimal_1.Decimal(conv.factorToBase.toString());
                overridePrice = conv.overridePrice
                    ? new decimal_1.Decimal(conv.overridePrice.toString())
                    : null;
            }
            const qty = new decimal_1.Decimal(item.quantity);
            const qtyInBase = qty.times(factor);
            const resolved = await this.pricing.resolveEffectivePrice({
                customerPriceListId: priceListId,
                productId: product.id,
                baseSalePrice: new decimal_1.Decimal(product.baseSalePrice.toString()),
                factorToBase: factor,
                uomOverridePrice: overridePrice,
                quantityInBase: qtyInBase,
            });
            const discountPct = new decimal_1.Decimal(item.discountPercent ?? 0);
            const grossLine = qty.times(resolved.unitPriceInRequestedUom);
            const discountAmt = grossLine.times(discountPct).dividedBy(100);
            const netLine = grossLine.minus(discountAmt);
            const taxRate = product.taxRule.isRetention
                ? new decimal_1.Decimal(0)
                : new decimal_1.Decimal(product.taxRule.ratePercent.toString());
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
        return (0, result_1.ok)({
            lines,
            subtotal,
            taxTotal,
            grandTotal: subtotal.plus(taxTotal),
        });
    }
};
exports.QuotesPresalesUseCase = QuotesPresalesUseCase;
exports.QuotesPresalesUseCase = QuotesPresalesUseCase = __decorate([
    (0, common_1.Injectable)(),
    __param(2, (0, common_1.Inject)(ports_1.AUDIT_LOGGER_PORT)),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        customer_pricing_use_case_1.CustomerPricingUseCase, Object])
], QuotesPresalesUseCase);
//# sourceMappingURL=quotes-presales.use-case.js.map