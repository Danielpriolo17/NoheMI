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
exports.CustomerPricingUseCase = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const ports_1 = require("../../../shared/application/ports");
const decimal_1 = require("../../../shared/domain/decimal");
const domain_error_1 = require("../../../shared/domain/domain-error");
const result_1 = require("../../../shared/domain/result");
const prisma_service_1 = require("../../../shared/infra/prisma.service");
let CustomerPricingUseCase = class CustomerPricingUseCase {
    prisma;
    auditLogger;
    constructor(prisma, auditLogger) {
        this.prisma = prisma;
        this.auditLogger = auditLogger;
    }
    async createPriceList(actor, input, ipAddress) {
        const code = input.code.trim().toUpperCase();
        const exists = await this.prisma.priceList.findUnique({ where: { code } });
        if (exists) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', `La lista de precios ${code} ya existe.`, 409));
        }
        const list = await this.prisma.priceList.create({
            data: { code, name: input.name.trim(), segment: input.segment },
        });
        await this.auditLogger.log({
            userId: actor.userId,
            branchId: actor.branchId,
            ipAddress,
            module: 'SALES_POS',
            action: 'PRICE_LIST_CREATED',
            entityName: 'PriceList',
            entityId: list.id,
            afterData: { code: list.code, segment: list.segment },
        });
        return (0, result_1.ok)(list);
    }
    async upsertPriceListItem(actor, input, ipAddress) {
        const [list, product] = await Promise.all([
            this.prisma.priceList.findUnique({ where: { id: input.priceListId } }),
            this.prisma.product.findUnique({ where: { id: input.productId } }),
        ]);
        if (!list)
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Lista de precios no encontrada.', 404));
        if (!product)
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Producto no encontrado.', 404));
        const minQtyStr = new decimal_1.Decimal(input.minQuantity).toFixed(4);
        const item = await this.prisma.priceListItem.upsert({
            where: {
                priceListId_productId_minQuantity: {
                    priceListId: input.priceListId,
                    productId: input.productId,
                    minQuantity: minQtyStr,
                },
            },
            update: {
                unitPrice: new decimal_1.Decimal(input.unitPrice).toFixed(4),
                maxDiscountPct: new decimal_1.Decimal(input.maxDiscountPct).toFixed(2),
            },
            create: {
                priceListId: input.priceListId,
                productId: input.productId,
                minQuantity: minQtyStr,
                unitPrice: new decimal_1.Decimal(input.unitPrice).toFixed(4),
                maxDiscountPct: new decimal_1.Decimal(input.maxDiscountPct).toFixed(2),
            },
        });
        await this.auditLogger.log({
            userId: actor.userId,
            branchId: actor.branchId,
            ipAddress,
            module: 'SALES_POS',
            action: 'PRICE_LIST_ITEM_UPSERTED',
            entityName: 'PriceListItem',
            entityId: item.id,
            afterData: {
                priceListId: item.priceListId,
                productId: item.productId,
                minQuantity: item.minQuantity.toString(),
                unitPrice: item.unitPrice.toString(),
            },
        });
        return (0, result_1.ok)(item);
    }
    async listPriceLists() {
        return this.prisma.priceList.findMany({
            include: { _count: { select: { items: true, customers: true } } },
            orderBy: { code: 'asc' },
        });
    }
    async createCustomer(actor, input, ipAddress) {
        const taxId = input.taxId.trim().toUpperCase();
        const exists = await this.prisma.customer.findUnique({ where: { taxId } });
        if (exists) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', `Ya existe un cliente con identificación ${taxId}.`, 409));
        }
        const customer = await this.prisma.customer.create({
            data: {
                taxId,
                fullName: input.fullName.trim(),
                segment: input.segment,
                priceListId: input.priceListId ?? null,
                email: input.email?.trim().toLowerCase() ?? null,
                phone: input.phone?.trim() ?? null,
                creditLimit: new decimal_1.Decimal(input.creditLimit ?? 0).toFixed(4),
                creditTermDays: input.creditTermDays ?? 0,
                gracePeriodDays: input.gracePeriodDays ?? 5,
                authorizedPickups: input.authorizedPickups
                    ? input.authorizedPickups
                    : client_1.Prisma.JsonNull,
                deliveryAddresses: input.deliveryAddresses
                    ? input.deliveryAddresses
                    : client_1.Prisma.JsonNull,
            },
        });
        await this.auditLogger.log({
            userId: actor.userId,
            branchId: actor.branchId,
            ipAddress,
            module: 'SALES_POS',
            action: 'CUSTOMER_CREATED',
            entityName: 'Customer',
            entityId: customer.id,
            afterData: {
                taxId: customer.taxId,
                segment: customer.segment,
                creditLimit: customer.creditLimit.toString(),
            },
        });
        return (0, result_1.ok)(customer);
    }
    async searchCustomers(query) {
        const q = query.trim();
        return this.prisma.customer.findMany({
            where: {
                isActive: true,
                ...(q
                    ? {
                        OR: [
                            { taxId: { contains: q, mode: 'insensitive' } },
                            { fullName: { contains: q, mode: 'insensitive' } },
                        ],
                    }
                    : {}),
            },
            include: { priceList: { select: { id: true, code: true, name: true } } },
            orderBy: { fullName: 'asc' },
            take: 30,
        });
    }
    async evaluateCreditStatus(customerId) {
        const customer = await this.prisma.customer.findUnique({
            where: { id: customerId },
        });
        if (!customer || !customer.isActive) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Cliente no encontrado o inactivo.', 404));
        }
        const graceCutoff = new Date();
        graceCutoff.setDate(graceCutoff.getDate() - customer.gracePeriodDays);
        const overdueReceivables = await this.prisma.accountReceivable.findMany({
            where: {
                customerId: customer.id,
                status: { in: ['PENDIENTE', 'PARCIAL', 'VENCIDA'] },
                balanceAmount: { gt: 0 },
                dueDate: { lt: graceCutoff },
            },
        });
        const overdueAmount = overdueReceivables.reduce((acc, r) => acc.plus(new decimal_1.Decimal(r.balanceAmount.toString())), new decimal_1.Decimal(0));
        const hasOverdue = overdueReceivables.length > 0;
        const effectiveBlocked = customer.isBlockedForOverdue || hasOverdue;
        if (hasOverdue && !customer.isBlockedForOverdue) {
            await this.prisma.customer.update({
                where: { id: customer.id },
                data: { isBlockedForOverdue: true },
            });
        }
        const creditLimit = new decimal_1.Decimal(customer.creditLimit.toString());
        const creditUsed = new decimal_1.Decimal(customer.creditUsed.toString());
        const creditAvailable = decimal_1.Decimal.max(0, creditLimit.minus(creditUsed));
        return (0, result_1.ok)({
            customerId: customer.id,
            taxId: customer.taxId,
            fullName: customer.fullName,
            segment: customer.segment,
            creditLimit: creditLimit.toFixed(4),
            creditUsed: creditUsed.toFixed(4),
            creditAvailable: creditAvailable.toFixed(4),
            advanceBalance: new decimal_1.Decimal(customer.advanceBalance.toString()).toFixed(4),
            isBlockedForOverdue: effectiveBlocked,
            overdueInvoicesCount: overdueReceivables.length,
            overdueAmount: overdueAmount.toFixed(4),
        });
    }
    async resolveEffectivePrice(params) {
        if (params.customerPriceListId) {
            const tiers = await this.prisma.priceListItem.findMany({
                where: {
                    priceListId: params.customerPriceListId,
                    productId: params.productId,
                    minQuantity: { lte: params.quantityInBase.toFixed(4) },
                },
                orderBy: { minQuantity: 'desc' },
                take: 1,
            });
            if (tiers[0]) {
                const basePrice = new decimal_1.Decimal(tiers[0].unitPrice.toString());
                return {
                    productId: params.productId,
                    unitPriceInBase: basePrice,
                    unitPriceInRequestedUom: basePrice.times(params.factorToBase),
                    maxDiscountPct: new decimal_1.Decimal(tiers[0].maxDiscountPct.toString()),
                    source: 'PRICE_LIST',
                };
            }
        }
        if (params.uomOverridePrice !== null) {
            return {
                productId: params.productId,
                unitPriceInRequestedUom: params.uomOverridePrice,
                unitPriceInBase: params.uomOverridePrice.dividedBy(params.factorToBase),
                maxDiscountPct: new decimal_1.Decimal(0),
                source: 'UOM_OVERRIDE',
            };
        }
        return {
            productId: params.productId,
            unitPriceInBase: params.baseSalePrice,
            unitPriceInRequestedUom: params.baseSalePrice.times(params.factorToBase),
            maxDiscountPct: new decimal_1.Decimal(0),
            source: 'BASE_PRICE',
        };
    }
};
exports.CustomerPricingUseCase = CustomerPricingUseCase;
exports.CustomerPricingUseCase = CustomerPricingUseCase = __decorate([
    (0, common_1.Injectable)(),
    __param(1, (0, common_1.Inject)(ports_1.AUDIT_LOGGER_PORT)),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService, Object])
], CustomerPricingUseCase);
//# sourceMappingURL=customer-pricing.use-case.js.map