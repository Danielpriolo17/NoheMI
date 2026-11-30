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
exports.KitUseCase = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const ports_1 = require("../../../shared/application/ports");
const decimal_1 = require("../../../shared/domain/decimal");
const domain_error_1 = require("../../../shared/domain/domain-error");
const result_1 = require("../../../shared/domain/result");
const prisma_service_1 = require("../../../shared/infra/prisma.service");
const inventory_ledger_service_1 = require("./inventory-ledger.service");
let KitUseCase = class KitUseCase {
    prisma;
    ledger;
    auditLogger;
    constructor(prisma, ledger, auditLogger) {
        this.prisma = prisma;
        this.ledger = ledger;
        this.auditLogger = auditLogger;
    }
    async configureKitComponents(actor, kitProductId, components, ipAddress) {
        if (components.length < 2) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'Un Kit o Combo debe contener al menos 2 SKUs componentes.', 400));
        }
        const kitProduct = await this.prisma.product.findUnique({
            where: { id: kitProductId },
        });
        if (!kitProduct || !kitProduct.isKit) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'El producto indicado no existe o no tiene bandera isKit=true.', 400));
        }
        const componentIds = components.map((c) => c.componentId);
        if (componentIds.includes(kitProductId)) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'Un kit no puede contenerse a sí mismo.', 400));
        }
        const ratioSum = components.reduce((acc, c) => acc.plus(new decimal_1.Decimal(c.priceWeightRatio)), new decimal_1.Decimal(0));
        if (ratioSum.minus(1).abs().gt(new decimal_1.Decimal('0.0001'))) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `La suma de priceWeightRatio para prorrateo debe ser exactamente 1.0000 (actual: ${ratioSum.toFixed(4)}).`, 400));
        }
        const dbComponents = await this.prisma.product.findMany({
            where: { id: { in: componentIds } },
            select: { id: true, isKit: true, sku: true },
        });
        if (dbComponents.length !== new Set(componentIds).size) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Uno o más SKUs componentes no existen o están duplicados.', 404));
        }
        const nestedKit = dbComponents.find((c) => c.isKit);
        if (nestedKit) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `No se permiten kits anidados (${nestedKit.sku}).`, 400));
        }
        await this.prisma.$transaction(async (tx) => {
            await tx.productKitItem.deleteMany({ where: { kitProductId } });
            await tx.productKitItem.createMany({
                data: components.map((c) => ({
                    kitProductId,
                    componentId: c.componentId,
                    quantityInBase: new decimal_1.Decimal(c.quantityInBase).toFixed(4),
                    priceWeightRatio: new decimal_1.Decimal(c.priceWeightRatio).toFixed(6),
                })),
            });
            await this.auditLogger.log({
                userId: actor.userId,
                branchId: actor.branchId,
                ipAddress,
                module: 'INVENTORY',
                action: 'KIT_COMPONENTS_CONFIGURED',
                entityName: 'Product',
                entityId: kitProductId,
                afterData: { components },
            }, tx);
        });
        const updated = await this.prisma.productKitItem.findMany({
            where: { kitProductId },
            include: {
                component: { select: { id: true, sku: true, name: true, baseSalePrice: true } },
            },
        });
        return (0, result_1.ok)({ kitProductId, components: updated });
    }
    async getDynamicAvailability(kitProductId, warehouseId) {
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
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Kit no encontrado.', 404));
        }
        if (kit.kitComponents.length === 0) {
            return (0, result_1.ok)({
                kitProductId: kit.id,
                sku: kit.sku,
                warehouseId,
                availableKits: 0,
                bottleneckComponent: null,
                components: [],
            });
        }
        let minKits = null;
        let bottleneckSku = null;
        const breakdown = kit.kitComponents.map((item) => {
            const bal = item.component.inventoryBalances[0];
            const avail = bal && !bal.salesBlocked
                ? new decimal_1.Decimal(bal.availableQty.toString())
                : new decimal_1.Decimal(0);
            const req = new decimal_1.Decimal(item.quantityInBase.toString());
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
        return (0, result_1.ok)({
            kitProductId: kit.id,
            sku: kit.sku,
            name: kit.name,
            warehouseId,
            availableKits: minKits ?? 0,
            bottleneckComponent: bottleneckSku,
            components: breakdown,
        });
    }
    async explodeKitInTransaction(tx, params) {
        const kitItems = await tx.productKitItem.findMany({
            where: { kitProductId: params.kitProductId },
            include: { component: { select: { id: true, sku: true } } },
        });
        if (kitItems.length === 0) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'El kit no tiene componentes configurados para explotar en Kardex.', 422));
        }
        await this.ledger.lockBalancesInOrder(tx, kitItems.map((ki) => ({
            productId: ki.componentId,
            warehouseId: params.warehouseId,
        })));
        const exploded = [];
        for (const item of kitItems) {
            const qtyToDeduct = new decimal_1.Decimal(item.quantityInBase.toString()).times(params.kitsSold);
            const ratio = new decimal_1.Decimal(item.priceWeightRatio.toString());
            const proratedRevenue = params.totalKitSaleRevenue.times(ratio);
            const exitRes = await this.ledger.applyExit(tx, {
                productId: item.componentId,
                warehouseId: params.warehouseId,
                quantityInBase: qtyToDeduct,
                movementType: params.moveToCustody
                    ? client_1.KardexMovementType.VENTA_CUSTODIA_RESERVA
                    : client_1.KardexMovementType.KIT_EXPLOSION_SALIDA,
                documentType: params.documentType,
                documentId: params.documentId,
                documentNumber: params.documentNumber,
                userId: params.userId,
                moveToCustody: params.moveToCustody,
                notes: `Explosión de Kit (${params.kitsSold.toFixed(2)} uds)`,
            });
            if (exitRes.isErr) {
                return (0, result_1.err)(exitRes.error);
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
        return (0, result_1.ok)(exploded);
    }
};
exports.KitUseCase = KitUseCase;
exports.KitUseCase = KitUseCase = __decorate([
    (0, common_1.Injectable)(),
    __param(2, (0, common_1.Inject)(ports_1.AUDIT_LOGGER_PORT)),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        inventory_ledger_service_1.InventoryLedgerService, Object])
], KitUseCase);
//# sourceMappingURL=kit.use-case.js.map