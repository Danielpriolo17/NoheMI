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
exports.TransfersCountsUseCase = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const ports_1 = require("../../../shared/application/ports");
const decimal_1 = require("../../../shared/domain/decimal");
const domain_error_1 = require("../../../shared/domain/domain-error");
const result_1 = require("../../../shared/domain/result");
const prisma_service_1 = require("../../../shared/infra/prisma.service");
const inventory_ledger_service_1 = require("./inventory-ledger.service");
let TransfersCountsUseCase = class TransfersCountsUseCase {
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
    async dispatchTransfer(actor, input, ipAddress) {
        if (input.originWarehouseId === input.destWarehouseId) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'La bodega origen y la bodega destino deben ser diferentes.', 400));
        }
        const [origin, dest] = await Promise.all([
            this.prisma.warehouse.findUnique({ where: { id: input.originWarehouseId } }),
            this.prisma.warehouse.findUnique({ where: { id: input.destWarehouseId } }),
        ]);
        if (!origin || !dest) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Bodega origen o destino no encontrada.', 404));
        }
        const transferNumber = `TRS-${Date.now()}`;
        return this.uow.runInTransaction(async (tx) => {
            const transfer = await tx.stockTransfer.create({
                data: {
                    transferNumber,
                    originWarehouseId: origin.id,
                    destWarehouseId: dest.id,
                    status: client_1.TransferStatus.EN_TRANSITO,
                    driverName: input.driverName?.trim() ?? null,
                    vehiclePlate: input.vehiclePlate?.trim().toUpperCase() ?? null,
                    dispatchedBy: actor.userId,
                },
            });
            const lockPairs = input.items.flatMap((i) => [
                { productId: i.productId, warehouseId: origin.id },
                { productId: i.productId, warehouseId: dest.id },
            ]);
            const locked = await this.ledger.lockBalancesInOrder(tx, lockPairs);
            for (const item of input.items) {
                const qty = new decimal_1.Decimal(item.quantityInBase);
                const exitRes = await this.ledger.applyExit(tx, {
                    productId: item.productId,
                    warehouseId: origin.id,
                    quantityInBase: qty,
                    movementType: client_1.KardexMovementType.TRASLADO_SALIDA,
                    documentType: 'STOCK_TRANSFER',
                    documentId: transfer.id,
                    documentNumber: transferNumber,
                    userId: actor.userId,
                    notes: `Traslado hacia ${dest.code}`,
                });
                if (exitRes.isErr) {
                    return (0, result_1.err)(exitRes.error);
                }
                const destBalance = locked.get(`${item.productId}:${dest.id}`);
                const nextInTransit = new decimal_1.Decimal(destBalance.inTransitQty).plus(qty);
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
            await this.auditLogger.log({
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
            }, tx);
            return (0, result_1.ok)({
                id: transfer.id,
                transferNumber,
                status: transfer.status,
                originWarehouse: origin.code,
                destWarehouse: dest.code,
            });
        });
    }
    async confirmTransferReceipt(actor, transferId, receivedItems, ipAddress) {
        const transfer = await this.prisma.stockTransfer.findUnique({
            where: { id: transferId },
            include: { items: true },
        });
        if (!transfer) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Traslado no encontrado.', 404));
        }
        if (transfer.status !== client_1.TransferStatus.EN_TRANSITO) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', `El traslado ${transfer.transferNumber} ya fue procesado (${transfer.status}).`, 409));
        }
        const receivedMap = new Map(receivedItems.map((r) => [r.productId, new decimal_1.Decimal(r.receivedQtyInBase)]));
        return this.uow.runInTransaction(async (tx) => {
            const lockPairs = transfer.items.flatMap((i) => [
                { productId: i.productId, warehouseId: transfer.originWarehouseId },
                { productId: i.productId, warehouseId: transfer.destWarehouseId },
            ]);
            const locked = await this.ledger.lockBalancesInOrder(tx, lockPairs);
            const shortages = [];
            for (const item of transfer.items) {
                const sentQty = new decimal_1.Decimal(item.sentQty.toString());
                const recQty = receivedMap.get(item.productId) ?? new decimal_1.Decimal(0);
                if (recQty.isNegative() || recQty.gt(sentQty)) {
                    return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `Cantidad recibida inválida para producto ${item.productId} (máximo enviado: ${sentQty.toFixed(4)}).`, 400));
                }
                const originBal = locked.get(`${item.productId}:${transfer.originWarehouseId}`);
                const destBal = locked.get(`${item.productId}:${transfer.destWarehouseId}`);
                const nextInTransit = decimal_1.Decimal.max(0, new decimal_1.Decimal(destBal.inTransitQty).minus(sentQty));
                await tx.inventoryBalance.update({
                    where: { id: destBal.id },
                    data: { inTransitQty: nextInTransit.toFixed(4) },
                });
                if (recQty.gt(0)) {
                    const entryRes = await this.ledger.applyEntry(tx, {
                        productId: item.productId,
                        warehouseId: transfer.destWarehouseId,
                        quantityInBase: recQty,
                        unitCost: new decimal_1.Decimal(originBal.averageCost),
                        movementType: client_1.KardexMovementType.TRASLADO_ENTRADA,
                        documentType: 'STOCK_TRANSFER',
                        documentId: transfer.id,
                        documentNumber: transfer.transferNumber,
                        userId: actor.userId,
                        recalculateCpp: true,
                        notes: `Confirmación traslado ${transfer.transferNumber}`,
                    });
                    if (entryRes.isErr)
                        return (0, result_1.err)(entryRes.error);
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
            const finalStatus = shortages.length > 0
                ? client_1.TransferStatus.RECIBIDO_CON_FALTANTE
                : client_1.TransferStatus.RECIBIDO_COMPLETO;
            await tx.stockTransfer.update({
                where: { id: transfer.id },
                data: {
                    status: finalStatus,
                    receivedBy: actor.userId,
                    receivedAt: new Date(),
                },
            });
            if (shortages.length > 0) {
                await tx.fraudAlert.create({
                    data: {
                        ruleCode: 'TRANSFER_IN_TRANSIT_SHORTAGE',
                        severity: client_1.FraudSeverity.ALTA,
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
            await this.auditLogger.log({
                userId: actor.userId,
                branchId: actor.branchId,
                ipAddress,
                module: 'INVENTORY',
                action: 'STOCK_TRANSFER_CONFIRMED',
                entityName: 'StockTransfer',
                entityId: transfer.id,
                afterData: { finalStatus, shortages },
            }, tx);
            return (0, result_1.ok)({
                id: transfer.id,
                transferNumber: transfer.transferNumber,
                status: finalStatus,
                shortages,
            });
        });
    }
    async listOverdueTransfers(maxHoursInTransit = 24) {
        const cutoff = new Date(Date.now() - maxHoursInTransit * 60 * 60 * 1000);
        return this.prisma.stockTransfer.findMany({
            where: {
                status: client_1.TransferStatus.EN_TRANSITO,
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
    async openCycleCount(actor, input, ipAddress) {
        const warehouse = await this.prisma.warehouse.findUnique({
            where: { id: input.warehouseId },
        });
        if (!warehouse) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Bodega no encontrada.', 404));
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
                    status: client_1.CycleCountStatus.ABIERTO,
                    createdBy: actor.userId,
                    items: {
                        create: uniqueIds.map((pid) => ({
                            productId: pid,
                            frozenSystemQty: balMap.get(pid)?.physicalQty.toString() ?? '0.0000',
                        })),
                    },
                },
                include: { items: true },
            });
            await this.auditLogger.log({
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
            }, tx);
            return cc;
        });
        return (0, result_1.ok)({
            id: created.id,
            countNumber: created.countNumber,
            warehouseId: created.warehouseId,
            scope: created.scope,
            status: created.status,
            skuCount: created.items.length,
        });
    }
    async submitBlindCount(actor, cycleCountId, input, ipAddress) {
        const cc = await this.prisma.cycleCount.findUnique({
            where: { id: cycleCountId },
            include: { items: true },
        });
        if (!cc) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Conteo cíclico no encontrado.', 404));
        }
        if (cc.status === client_1.CycleCountStatus.CERRADO) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', 'Este conteo cíclico ya fue cerrado.', 409));
        }
        if (input.passNumber === 2 && cc.status !== client_1.CycleCountStatus.RECONTEO_REQUERIDO) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'El conteo no requiere segundo reconteo en este momento.', 400));
        }
        const itemMap = new Map(cc.items.map((i) => [i.productId, i]));
        const tolerance = new decimal_1.Decimal(input.toleranceUnits ?? 0);
        const skusRequiringRecount = [];
        await this.prisma.$transaction(async (tx) => {
            for (const c of input.counts) {
                const item = itemMap.get(c.productId);
                if (!item)
                    continue;
                const counted = new decimal_1.Decimal(c.countedQty);
                const frozen = new decimal_1.Decimal(item.frozenSystemQty.toString());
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
                }
                else {
                    await tx.cycleCountItem.update({
                        where: { id: item.id },
                        data: {
                            secondCountQty: counted.toFixed(4),
                            adjustmentReason: c.adjustmentReason ?? item.adjustmentReason,
                        },
                    });
                }
            }
            const nextStatus = input.passNumber === 1 && skusRequiringRecount.length > 0
                ? client_1.CycleCountStatus.RECONTEO_REQUERIDO
                : client_1.CycleCountStatus.PENDIENTE_APROBACION;
            await tx.cycleCount.update({
                where: { id: cc.id },
                data: { status: nextStatus },
            });
            await this.auditLogger.log({
                userId: actor.userId,
                branchId: actor.branchId,
                ipAddress,
                module: 'INVENTORY',
                action: input.passNumber === 1
                    ? 'CYCLE_COUNT_FIRST_PASS_SUBMITTED'
                    : 'CYCLE_COUNT_SECOND_PASS_SUBMITTED',
                entityName: 'CycleCount',
                entityId: cc.id,
                afterData: {
                    nextStatus,
                    recountRequiredCount: skusRequiringRecount.length,
                },
            }, tx);
        });
        return (0, result_1.ok)({
            cycleCountId: cc.id,
            countNumber: cc.countNumber,
            passNumber: input.passNumber,
            status: input.passNumber === 1 && skusRequiringRecount.length > 0
                ? client_1.CycleCountStatus.RECONTEO_REQUERIDO
                : client_1.CycleCountStatus.PENDIENTE_APROBACION,
            skusRequiringRecount,
        });
    }
    async approveAndPostAdjustments(actor, cycleCountId, defaultReason, ipAddress) {
        const cc = await this.prisma.cycleCount.findUnique({
            where: { id: cycleCountId },
            include: { items: true },
        });
        if (!cc) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Conteo cíclico no encontrado.', 404));
        }
        if (cc.status !== client_1.CycleCountStatus.PENDIENTE_APROBACION) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', `El conteo ${cc.countNumber} debe estar en PENDIENTE_APROBACION (actual: ${cc.status}).`, 409));
        }
        return this.uow.runInTransaction(async (tx) => {
            let exactMatches = 0;
            let surplusValuation = new decimal_1.Decimal(0);
            let shortageValuation = new decimal_1.Decimal(0);
            for (const item of cc.items) {
                const finalCountRaw = item.secondCountQty ?? item.firstCountQty;
                if (finalCountRaw === null) {
                    return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `El producto ${item.productId} no tiene conteo registrado.`, 400));
                }
                const frozen = new decimal_1.Decimal(item.frozenSystemQty.toString());
                const finalCount = new decimal_1.Decimal(finalCountRaw.toString());
                const diff = finalCount.minus(frozen);
                const reason = item.adjustmentReason ?? defaultReason;
                if (diff.isZero()) {
                    exactMatches += 1;
                }
                else if (diff.gt(0)) {
                    const bal = await tx.inventoryBalance.findUnique({
                        where: {
                            productId_warehouseId: {
                                productId: item.productId,
                                warehouseId: cc.warehouseId,
                            },
                        },
                    });
                    const unitCost = new decimal_1.Decimal(bal?.averageCost.toString() ?? '0');
                    const entryRes = await this.ledger.applyEntry(tx, {
                        productId: item.productId,
                        warehouseId: cc.warehouseId,
                        quantityInBase: diff,
                        unitCost,
                        movementType: client_1.KardexMovementType.AJUSTE_POSITIVO,
                        documentType: 'CYCLE_COUNT',
                        documentId: cc.id,
                        documentNumber: cc.countNumber,
                        userId: actor.userId,
                        recalculateCpp: false,
                        notes: `Ajuste positivo conteo (${reason})`,
                    });
                    if (entryRes.isErr)
                        return (0, result_1.err)(entryRes.error);
                    surplusValuation = surplusValuation.plus(diff.times(unitCost));
                }
                else {
                    const absDiff = diff.abs();
                    const exitRes = await this.ledger.applyExit(tx, {
                        productId: item.productId,
                        warehouseId: cc.warehouseId,
                        quantityInBase: absDiff,
                        movementType: client_1.KardexMovementType.AJUSTE_NEGATIVO,
                        documentType: 'CYCLE_COUNT',
                        documentId: cc.id,
                        documentNumber: cc.countNumber,
                        userId: actor.userId,
                        allowWhenSalesBlocked: true,
                        notes: `Ajuste negativo conteo (${reason})`,
                    });
                    if (exitRes.isErr)
                        return (0, result_1.err)(exitRes.error);
                    shortageValuation = shortageValuation.plus(absDiff.times(exitRes.value.unitCostApplied));
                }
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
            const iraPercent = totalSkus > 0
                ? Number(((exactMatches / totalSkus) * 100).toFixed(2))
                : 100;
            await tx.cycleCount.update({
                where: { id: cc.id },
                data: {
                    status: client_1.CycleCountStatus.CERRADO,
                    approvedBy: actor.userId,
                    closedAt: new Date(),
                },
            });
            await this.auditLogger.log({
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
            }, tx);
            return (0, result_1.ok)({
                cycleCountId: cc.id,
                countNumber: cc.countNumber,
                status: client_1.CycleCountStatus.CERRADO,
                totalSkus,
                exactMatches,
                iraPercent,
                surplusValuation: surplusValuation.toFixed(4),
                shortageValuation: shortageValuation.toFixed(4),
                netEconomicImpact: surplusValuation.minus(shortageValuation).toFixed(4),
            });
        });
    }
};
exports.TransfersCountsUseCase = TransfersCountsUseCase;
exports.TransfersCountsUseCase = TransfersCountsUseCase = __decorate([
    (0, common_1.Injectable)(),
    __param(2, (0, common_1.Inject)(ports_1.UNIT_OF_WORK_PORT)),
    __param(3, (0, common_1.Inject)(ports_1.AUDIT_LOGGER_PORT)),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        inventory_ledger_service_1.InventoryLedgerService, Object, Object])
], TransfersCountsUseCase);
//# sourceMappingURL=transfers-counts.use-case.js.map