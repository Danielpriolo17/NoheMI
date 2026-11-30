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
exports.InventoryLedgerService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const ports_1 = require("../../../shared/application/ports");
const decimal_1 = require("../../../shared/domain/decimal");
const domain_error_1 = require("../../../shared/domain/domain-error");
const result_1 = require("../../../shared/domain/result");
let InventoryLedgerService = class InventoryLedgerService {
    auditLogger;
    constructor(auditLogger) {
        this.auditLogger = auditLogger;
    }
    async lockBalancesInOrder(tx, pairs) {
        const uniqueMap = new Map();
        for (const p of pairs) {
            uniqueMap.set(`${p.productId}:${p.warehouseId}`, p);
        }
        const sorted = Array.from(uniqueMap.values()).sort((a, b) => {
            const prodCmp = a.productId.localeCompare(b.productId);
            return prodCmp !== 0 ? prodCmp : a.warehouseId.localeCompare(b.warehouseId);
        });
        const locked = new Map();
        for (const pair of sorted) {
            await tx.$executeRaw `
        INSERT INTO "inventory_balances" ("id", "productId", "warehouseId", "updatedAt")
        VALUES (gen_random_uuid(), ${pair.productId}::uuid, ${pair.warehouseId}::uuid, NOW())
        ON CONFLICT ("productId", "warehouseId") DO NOTHING
      `;
            const rows = await tx.$queryRaw `
        SELECT
          "id",
          "productId",
          "warehouseId",
          "physicalQty"::text AS "physicalQty",
          "availableQty"::text AS "availableQty",
          "custodyQty"::text AS "custodyQty",
          "inTransitQty"::text AS "inTransitQty",
          "averageCost"::text AS "averageCost",
          "minStock"::text AS "minStock",
          "maxStock"::text AS "maxStock",
          "salesBlocked"
        FROM "inventory_balances"
        WHERE "productId" = ${pair.productId}::uuid
          AND "warehouseId" = ${pair.warehouseId}::uuid
        FOR UPDATE
      `;
            if (rows[0]) {
                locked.set(`${pair.productId}:${pair.warehouseId}`, rows[0]);
            }
        }
        return locked;
    }
    async applyEntry(tx, cmd) {
        if (cmd.quantityInBase.lte(0)) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'La cantidad de entrada al Kardex debe ser mayor a cero.', 400));
        }
        if (cmd.unitCost.isNegative()) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'El costo unitario de entrada no puede ser negativo.', 400));
        }
        const lockedMap = await this.lockBalancesInOrder(tx, [
            { productId: cmd.productId, warehouseId: cmd.warehouseId },
        ]);
        const balance = lockedMap.get(`${cmd.productId}:${cmd.warehouseId}`);
        if (!balance) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'No se pudo inicializar el saldo de inventario.', 404));
        }
        const prevPhysical = new decimal_1.Decimal(balance.physicalQty);
        const prevAvailable = new decimal_1.Decimal(balance.availableQty);
        const prevCustody = new decimal_1.Decimal(balance.custodyQty);
        const prevAvgCost = new decimal_1.Decimal(balance.averageCost);
        const newAvailable = prevAvailable.plus(cmd.quantityInBase);
        const newPhysical = prevPhysical.plus(cmd.quantityInBase);
        let newAvgCost = prevAvgCost;
        if (cmd.recalculateCpp) {
            const currentValuation = prevPhysical.times(prevAvgCost);
            const entryValuation = cmd.quantityInBase.times(cmd.unitCost);
            newAvgCost = newPhysical.gt(0)
                ? currentValuation.plus(entryValuation).dividedBy(newPhysical)
                : cmd.unitCost;
        }
        const unitCostApplied = cmd.recalculateCpp ? cmd.unitCost : prevAvgCost;
        const totalCost = cmd.quantityInBase.times(unitCostApplied);
        await tx.inventoryBalance.update({
            where: { id: balance.id },
            data: {
                physicalQty: newPhysical.toFixed(4),
                availableQty: newAvailable.toFixed(4),
                averageCost: newAvgCost.toFixed(4),
            },
        });
        const kardex = await tx.kardexMovement.create({
            data: {
                productId: cmd.productId,
                warehouseId: cmd.warehouseId,
                movementType: cmd.movementType,
                quantityDelta: cmd.quantityInBase.toFixed(4),
                previousQty: prevAvailable.toFixed(4),
                newQty: newAvailable.toFixed(4),
                unitCost: unitCostApplied.toFixed(4),
                totalCost: totalCost.toFixed(4),
                documentType: cmd.documentType,
                documentId: cmd.documentId,
                documentNumber: cmd.documentNumber,
                userId: cmd.userId,
                notes: cmd.notes ?? null,
            },
        });
        const stockAlert = await this.evaluateStockThresholds(tx, balance, newAvailable);
        return (0, result_1.ok)({
            balanceId: balance.id,
            productId: cmd.productId,
            warehouseId: cmd.warehouseId,
            previousAvailableQty: prevAvailable,
            newAvailableQty: newAvailable,
            newPhysicalQty: newPhysical,
            newCustodyQty: prevCustody,
            unitCostApplied,
            newAverageCost: newAvgCost,
            kardexMovementId: kardex.id,
            stockAlert,
        });
    }
    async applyExit(tx, cmd) {
        if (cmd.quantityInBase.lte(0)) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'La cantidad de salida debe ser estrictamente positiva.', 400));
        }
        const lockedMap = await this.lockBalancesInOrder(tx, [
            { productId: cmd.productId, warehouseId: cmd.warehouseId },
        ]);
        const balance = lockedMap.get(`${cmd.productId}:${cmd.warehouseId}`);
        if (!balance) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Saldo de inventario no encontrado.', 404));
        }
        if (balance.salesBlocked && !cmd.allowWhenSalesBlocked) {
            return (0, result_1.err)((0, domain_error_1.domainError)('SKU_SALES_BLOCKED', 'Artículo bloqueado temporalmente por reporte de stock fantasma (CB-02). Requiere conteo cíclico.', 409, { productId: cmd.productId, warehouseId: cmd.warehouseId }));
        }
        const prevPhysical = new decimal_1.Decimal(balance.physicalQty);
        const prevAvailable = new decimal_1.Decimal(balance.availableQty);
        const prevCustody = new decimal_1.Decimal(balance.custodyQty);
        const avgCost = new decimal_1.Decimal(balance.averageCost);
        let newPhysical = prevPhysical;
        let newAvailable = prevAvailable;
        let newCustody = prevCustody;
        let previousTrackQty = prevAvailable;
        let newTrackQty = prevAvailable;
        let deltaSign = cmd.quantityInBase.negated();
        if (cmd.moveToCustody) {
            if (prevAvailable.lt(cmd.quantityInBase)) {
                return (0, result_1.err)((0, domain_error_1.domainError)('INSUFFICIENT_STOCK', `Stock disponible insuficiente. Disponible actual: ${prevAvailable.toFixed(4)}.`, 409, {
                    productId: cmd.productId,
                    warehouseId: cmd.warehouseId,
                    availableQty: prevAvailable.toFixed(4),
                    requestedQty: cmd.quantityInBase.toFixed(4),
                }));
            }
            newAvailable = prevAvailable.minus(cmd.quantityInBase);
            newCustody = prevCustody.plus(cmd.quantityInBase);
            newTrackQty = newAvailable;
        }
        else if (cmd.fromCustody) {
            if (prevCustody.lt(cmd.quantityInBase)) {
                return (0, result_1.err)((0, domain_error_1.domainError)('INSUFFICIENT_STOCK', `Saldo en custodia insuficiente. Custodia actual: ${prevCustody.toFixed(4)}.`, 409, {
                    productId: cmd.productId,
                    custodyQty: prevCustody.toFixed(4),
                    requestedQty: cmd.quantityInBase.toFixed(4),
                }));
            }
            previousTrackQty = prevCustody;
            newCustody = prevCustody.minus(cmd.quantityInBase);
            if (cmd.movementType === client_1.KardexMovementType.CANCELACION_CUSTODIA) {
                newAvailable = prevAvailable.plus(cmd.quantityInBase);
                deltaSign = cmd.quantityInBase;
            }
            else {
                newPhysical = prevPhysical.minus(cmd.quantityInBase);
            }
            newTrackQty = newCustody;
        }
        else {
            if (prevAvailable.lt(cmd.quantityInBase)) {
                return (0, result_1.err)((0, domain_error_1.domainError)('INSUFFICIENT_STOCK', `Stock disponible insuficiente (CB-02). Disponible actual: ${prevAvailable.toFixed(4)}.`, 409, {
                    productId: cmd.productId,
                    warehouseId: cmd.warehouseId,
                    availableQty: prevAvailable.toFixed(4),
                    requestedQty: cmd.quantityInBase.toFixed(4),
                }));
            }
            newAvailable = prevAvailable.minus(cmd.quantityInBase);
            newPhysical = prevPhysical.minus(cmd.quantityInBase);
            newTrackQty = newAvailable;
        }
        await tx.inventoryBalance.update({
            where: { id: balance.id },
            data: {
                physicalQty: newPhysical.toFixed(4),
                availableQty: newAvailable.toFixed(4),
                custodyQty: newCustody.toFixed(4),
            },
        });
        const totalCost = cmd.quantityInBase.times(avgCost);
        const kardex = await tx.kardexMovement.create({
            data: {
                productId: cmd.productId,
                warehouseId: cmd.warehouseId,
                movementType: cmd.movementType,
                quantityDelta: deltaSign.toFixed(4),
                previousQty: previousTrackQty.toFixed(4),
                newQty: newTrackQty.toFixed(4),
                unitCost: avgCost.toFixed(4),
                totalCost: totalCost.toFixed(4),
                documentType: cmd.documentType,
                documentId: cmd.documentId,
                documentNumber: cmd.documentNumber,
                userId: cmd.userId,
                notes: cmd.notes ?? null,
            },
        });
        const stockAlert = await this.evaluateStockThresholds(tx, balance, newAvailable);
        return (0, result_1.ok)({
            balanceId: balance.id,
            productId: cmd.productId,
            warehouseId: cmd.warehouseId,
            previousAvailableQty: prevAvailable,
            newAvailableQty: newAvailable,
            newPhysicalQty: newPhysical,
            newCustodyQty: newCustody,
            unitCostApplied: avgCost,
            newAverageCost: avgCost,
            kardexMovementId: kardex.id,
            stockAlert,
        });
    }
    async evaluateStockThresholds(tx, balance, newAvailable) {
        const minStock = new decimal_1.Decimal(balance.minStock);
        const maxStock = new decimal_1.Decimal(balance.maxStock);
        if (minStock.gt(0) && newAvailable.lte(minStock)) {
            await tx.outboxEvent.create({
                data: {
                    eventType: 'INVENTORY_LOW_STOCK_ALERT',
                    aggregateId: balance.productId,
                    payload: {
                        productId: balance.productId,
                        warehouseId: balance.warehouseId,
                        availableQty: newAvailable.toFixed(4),
                        minStock: minStock.toFixed(4),
                    },
                },
            });
            return 'LOW_STOCK';
        }
        if (maxStock.gt(0) && newAvailable.gt(maxStock)) {
            await tx.outboxEvent.create({
                data: {
                    eventType: 'INVENTORY_OVER_STOCK_ALERT',
                    aggregateId: balance.productId,
                    payload: {
                        productId: balance.productId,
                        warehouseId: balance.warehouseId,
                        availableQty: newAvailable.toFixed(4),
                        maxStock: maxStock.toFixed(4),
                    },
                },
            });
            return 'OVER_STOCK';
        }
        return null;
    }
};
exports.InventoryLedgerService = InventoryLedgerService;
exports.InventoryLedgerService = InventoryLedgerService = __decorate([
    (0, common_1.Injectable)(),
    __param(0, (0, common_1.Inject)(ports_1.AUDIT_LOGGER_PORT)),
    __metadata("design:paramtypes", [Object])
], InventoryLedgerService);
//# sourceMappingURL=inventory-ledger.service.js.map