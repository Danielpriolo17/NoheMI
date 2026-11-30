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
exports.UomShrinkageUseCase = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const uuid_1 = require("uuid");
const ports_1 = require("../../../shared/application/ports");
const decimal_1 = require("../../../shared/domain/decimal");
const domain_error_1 = require("../../../shared/domain/domain-error");
const result_1 = require("../../../shared/domain/result");
const prisma_service_1 = require("../../../shared/infra/prisma.service");
const inventory_ledger_service_1 = require("./inventory-ledger.service");
let UomShrinkageUseCase = class UomShrinkageUseCase {
    prisma;
    ledger;
    uow;
    auditLogger;
    constructor(prisma, ledger, uow, auditLogger) {
        this.prisma = prisma;
        this.ledger = ledger;
        this.uow = uow;
        this.auditLogger = auditLogger;
    }
    async convertToBase(params) {
        const qty = new decimal_1.Decimal(params.quantity);
        if (qty.lte(0)) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'La cantidad debe ser mayor a cero.', 400));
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
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Producto no encontrado.', 404));
        }
        const targetCode = params.uomCode.trim().toUpperCase();
        let factor = new decimal_1.Decimal(1);
        let allowDecimals = product.baseUom.allowDecimals;
        if (targetCode !== product.baseUom.code) {
            const conv = product.unitConversions.find((c) => c.uom.code === targetCode);
            if (!conv) {
                return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `La unidad '${targetCode}' no está habilitada para el SKU ${product.sku}.`, 400));
            }
            factor = new decimal_1.Decimal(conv.factorToBase.toString());
            allowDecimals = conv.uom.allowDecimals;
        }
        if (!allowDecimals && !qty.isInteger()) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `La unidad '${targetCode}' no admite cantidades decimales.`, 400));
        }
        const convertedBaseQty = qty.times(factor);
        const totalAvailableBase = product.inventoryBalances.reduce((acc, b) => acc.plus(new decimal_1.Decimal(b.availableQty.toString())), new decimal_1.Decimal(0));
        const avgCostBase = product.inventoryBalances.length > 0
            ? new decimal_1.Decimal(product.inventoryBalances[0].averageCost.toString())
            : new decimal_1.Decimal(0);
        const equivalentPacksAvailable = product.unitConversions.map((c) => {
            const f = new decimal_1.Decimal(c.factorToBase.toString());
            return {
                uomCode: c.uom.code,
                uomName: c.uom.name,
                quantity: f.gt(0) ? totalAvailableBase.dividedBy(f).toFixed(4) : '0.0000',
            };
        });
        return (0, result_1.ok)({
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
    async registerCuttingShrinkage(actor, input, ipAddress) {
        const qty = new decimal_1.Decimal(input.shrinkageQtyInBase);
        if (qty.lte(0)) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'La cantidad de merma debe ser mayor a cero.', 400));
        }
        const product = await this.prisma.product.findUnique({
            where: { id: input.productId },
            include: { category: true, baseUom: true },
        });
        if (!product) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Producto no encontrado.', 404));
        }
        if (!product.isCuttable) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `El artículo ${product.sku} no está marcado como material cortable/fraccionable (CB-05).`, 400));
        }
        const maxPct = new decimal_1.Decimal(product.category.maxShrinkagePercent.toString());
        if (maxPct.lte(0)) {
            return (0, result_1.err)((0, domain_error_1.domainError)('SHRINKAGE_LIMIT_EXCEEDED', `La categoría '${product.category.name}' tiene tope de merma 0%. Requiere ajuste aprobado por Gerencia.`, 422));
        }
        const startOfMonth = new Date();
        startOfMonth.setDate(1);
        startOfMonth.setHours(0, 0, 0, 0);
        const [monthlyExitsAgg, monthlyShrinkageAgg, currentBalance] = await Promise.all([
            this.prisma.kardexMovement.aggregate({
                where: {
                    productId: product.id,
                    warehouseId: input.warehouseId,
                    createdAt: { gte: startOfMonth },
                    movementType: {
                        in: [
                            client_1.KardexMovementType.VENTA_POS,
                            client_1.KardexMovementType.VENTA_CUSTODIA_RESERVA,
                            client_1.KardexMovementType.KIT_EXPLOSION_SALIDA,
                            client_1.KardexMovementType.COMPRA_RECEPCION,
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
                    movementType: client_1.KardexMovementType.MERMA_CORTE,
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
            ? new decimal_1.Decimal(currentBalance.physicalQty.toString())
            : new decimal_1.Decimal(0);
        const operatedVolume = new decimal_1.Decimal(monthlyExitsAgg._sum.quantityDelta?.toString() ?? '0')
            .abs()
            .plus(currentStock);
        const accumulatedShrinkage = new decimal_1.Decimal(monthlyShrinkageAgg._sum.quantityDelta?.toString() ?? '0')
            .abs()
            .plus(qty);
        const maxAllowedQty = operatedVolume.times(maxPct).dividedBy(100);
        if (operatedVolume.lte(0) || accumulatedShrinkage.gt(maxAllowedQty)) {
            const effectivePct = operatedVolume.gt(0)
                ? accumulatedShrinkage.dividedBy(operatedVolume).times(100).toFixed(2)
                : '100.00';
            await this.prisma.fraudAlert.create({
                data: {
                    ruleCode: 'SHRINKAGE_LIMIT_EXCEEDED',
                    severity: client_1.FraudSeverity.ALTA,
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
            return (0, result_1.err)((0, domain_error_1.domainError)('SHRINKAGE_LIMIT_EXCEEDED', `Tope mensual de merma técnica superado (${effectivePct}% > ${maxPct.toFixed(2)}%). Se bloqueó el ajuste automático y se notificó a Auditoría (CB-05).`, 422, {
                accumulatedShrinkage: accumulatedShrinkage.toFixed(4),
                maxAllowedQty: maxAllowedQty.toFixed(4),
            }));
        }
        const docId = (0, uuid_1.v4)();
        const docNumber = `MRM-${Date.now()}`;
        const mutation = await this.uow.runInTransaction(async (tx) => {
            const exitRes = await this.ledger.applyExit(tx, {
                productId: product.id,
                warehouseId: input.warehouseId,
                quantityInBase: qty,
                movementType: client_1.KardexMovementType.MERMA_CORTE,
                documentType: 'MERMA_CORTE',
                documentId: docId,
                documentNumber: docNumber,
                userId: actor.userId,
                allowWhenSalesBlocked: true,
                notes: input.notes.trim(),
            });
            if (exitRes.isErr)
                return (0, result_1.err)(exitRes.error);
            await this.auditLogger.log({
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
            }, tx);
            return (0, result_1.ok)({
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
};
exports.UomShrinkageUseCase = UomShrinkageUseCase;
exports.UomShrinkageUseCase = UomShrinkageUseCase = __decorate([
    (0, common_1.Injectable)(),
    __param(2, (0, common_1.Inject)(ports_1.UNIT_OF_WORK_PORT)),
    __param(3, (0, common_1.Inject)(ports_1.AUDIT_LOGGER_PORT)),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        inventory_ledger_service_1.InventoryLedgerService, Object, Object])
], UomShrinkageUseCase);
//# sourceMappingURL=uom-shrinkage.use-case.js.map