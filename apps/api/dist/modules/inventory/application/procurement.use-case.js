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
exports.ProcurementUseCase = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const ports_1 = require("../../../shared/application/ports");
const decimal_1 = require("../../../shared/domain/decimal");
const domain_error_1 = require("../../../shared/domain/domain-error");
const result_1 = require("../../../shared/domain/result");
const prisma_service_1 = require("../../../shared/infra/prisma.service");
const inventory_ledger_service_1 = require("./inventory-ledger.service");
let ProcurementUseCase = class ProcurementUseCase {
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
    async createSupplier(actor, input, ipAddress) {
        const taxId = input.taxId.trim().toUpperCase();
        const exists = await this.prisma.supplier.findUnique({ where: { taxId } });
        if (exists) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', `El proveedor con NIT/ID ${taxId} ya existe.`, 409));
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
        return (0, result_1.ok)(supplier);
    }
    async listSuppliers() {
        return this.prisma.supplier.findMany({
            orderBy: { businessName: 'asc' },
        });
    }
    async createPurchaseOrder(actor, input, ipAddress) {
        const [supplier, warehouse] = await Promise.all([
            this.prisma.supplier.findUnique({ where: { id: input.supplierId } }),
            this.prisma.warehouse.findUnique({ where: { id: input.warehouseId } }),
        ]);
        if (!supplier || !supplier.isActive) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Proveedor no encontrado o inactivo.', 404));
        }
        if (!warehouse || !warehouse.allowsReceiving) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'La bodega destino no existe o no está habilitada para recepción de proveedores.', 400));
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
        let subtotal = new decimal_1.Decimal(0);
        let taxTotal = new decimal_1.Decimal(0);
        const preparedItems = [];
        for (const item of input.items) {
            const prod = productMap.get(item.productId);
            if (!prod || !prod.isActive || prod.isKit) {
                return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `Producto ${item.productId} inválido, inactivo o es un Kit (compre los componentes).`, 400));
            }
            const uomCode = item.uomCode.trim().toUpperCase();
            let factor = new decimal_1.Decimal(1);
            if (uomCode !== prod.baseUom.code) {
                const conv = prod.unitConversions.find((c) => c.uom.code === uomCode);
                if (!conv) {
                    return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `Unidad de compra '${uomCode}' no configurada para SKU ${prod.sku}.`, 400));
                }
                factor = new decimal_1.Decimal(conv.factorToBase.toString());
            }
            const qty = new decimal_1.Decimal(item.orderedQty);
            const price = new decimal_1.Decimal(item.unitPrice);
            const lineSub = qty.times(price);
            const taxRate = new decimal_1.Decimal(prod.taxRule.ratePercent.toString());
            const lineTax = prod.taxRule.isRetention
                ? new decimal_1.Decimal(0)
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
                    status: client_1.PurchaseOrderStatus.BORRADOR,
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
            await this.auditLogger.log({
                userId: actor.userId,
                branchId: actor.branchId,
                ipAddress,
                module: 'PROCUREMENT',
                action: 'PURCHASE_ORDER_CREATED',
                entityName: 'PurchaseOrder',
                entityId: po.id,
                afterData: { orderNumber: po.orderNumber, total: po.total.toString() },
            }, tx);
            return po;
        });
        return (0, result_1.ok)(created);
    }
    async approvePurchaseOrder(actor, purchaseOrderId, ipAddress) {
        const po = await this.prisma.purchaseOrder.findUnique({
            where: { id: purchaseOrderId },
        });
        if (!po) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Orden de compra no encontrada.', 404));
        }
        if (po.status !== client_1.PurchaseOrderStatus.BORRADOR) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', `La OC ${po.orderNumber} está en estado ${po.status} y no puede aprobarse.`, 409));
        }
        const updated = await this.prisma.purchaseOrder.update({
            where: { id: po.id },
            data: {
                status: client_1.PurchaseOrderStatus.APROBADA,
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
        return (0, result_1.ok)(updated);
    }
    async getPurchaseOrderView(actor, purchaseOrderId) {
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
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Orden de compra no encontrada.', 404));
        }
        if (!actor.canViewCashExpected) {
            return (0, result_1.ok)({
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
        return (0, result_1.ok)({ ...po, blindMode: false });
    }
    async registerBlindReceipt(actor, input, ipAddress) {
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
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Orden de compra no encontrada.', 404));
        }
        if (po.status !== client_1.PurchaseOrderStatus.APROBADA &&
            po.status !== client_1.PurchaseOrderStatus.PARCIALMENTE_RECIBIDA) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', `La OC ${po.orderNumber} no está habilitada para recepción (estado: ${po.status}).`, 409));
        }
        const dupInvoice = await this.prisma.accountPayable.findUnique({
            where: {
                supplierId_supplierInvoiceNum: {
                    supplierId: po.supplierId,
                    supplierInvoiceNum: input.supplierInvoiceNum.trim(),
                },
            },
        });
        if (dupInvoice) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', `La factura '${input.supplierInvoiceNum}' ya fue causada para este proveedor.`, 409));
        }
        const poItemMap = new Map(po.items.map((i) => [i.productId, i]));
        const extraCharges = new decimal_1.Decimal(input.freightCost ?? 0).plus(new decimal_1.Decimal(input.insuranceCost ?? 0));
        let totalGoodMerchandiseValue = new decimal_1.Decimal(0);
        let hasDiscrepancies = false;
        const evaluatedLines = [];
        for (const line of input.items) {
            const poItem = poItemMap.get(line.productId);
            if (!poItem) {
                return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `El producto ${line.productId} no pertenece a la OC ${po.orderNumber}.`, 400));
            }
            const counted = new decimal_1.Decimal(line.countedQtyInBase);
            const damaged = new decimal_1.Decimal(line.damagedQtyInBase ?? 0);
            if (counted.isNegative() || damaged.isNegative() || counted.plus(damaged).lte(0)) {
                return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `Cantidades inválidas para SKU ${poItem.product.sku}.`, 400));
            }
            const serials = (line.serialNumbers ?? []).map((s) => s.trim()).filter(Boolean);
            if (poItem.product.requiresSerial) {
                if (!counted.isInteger() || serials.length !== counted.toNumber()) {
                    return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `El SKU seriado ${poItem.product.sku} requiere exactamente ${counted.toFixed(0)} número(s) de serie únicos.`, 400));
                }
                if (new Set(serials).size !== serials.length) {
                    return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `Existen números de serie duplicados para ${poItem.product.sku}.`, 400));
                }
            }
            const factor = new decimal_1.Decimal(poItem.factorToBase.toString());
            const remainingInOrderUom = new decimal_1.Decimal(poItem.orderedQty.toString()).minus(new decimal_1.Decimal(poItem.receivedQty.toString()));
            const expectedRemainingInBase = remainingInOrderUom.times(factor);
            if (damaged.gt(0) || !counted.eq(expectedRemainingInBase)) {
                hasDiscrepancies = true;
            }
            const baseUnitCost = new decimal_1.Decimal(poItem.unitPrice.toString()).dividedBy(factor);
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
        if (evaluatedLines.length < po.items.filter((i) => new decimal_1.Decimal(i.orderedQty.toString()).gt(new decimal_1.Decimal(i.receivedQty.toString()))).length) {
            hasDiscrepancies = true;
        }
        const receiptNumber = `REC-${Date.now()}`;
        const result = await this.uow.runInTransaction(async (tx) => {
            const receipt = await tx.goodsReceipt.create({
                data: {
                    receiptNumber,
                    purchaseOrderId: po.id,
                    warehouseId: po.warehouseId,
                    supplierInvoiceNum: input.supplierInvoiceNum.trim(),
                    freightCost: new decimal_1.Decimal(input.freightCost ?? 0).toFixed(4),
                    insuranceCost: new decimal_1.Decimal(input.insuranceCost ?? 0).toFixed(4),
                    status: hasDiscrepancies
                        ? client_1.GoodsReceiptStatus.CON_DISCREPANCIA
                        : client_1.GoodsReceiptStatus.APROBADA,
                    hasDiscrepancies,
                    receivedBy: actor.userId,
                    approvedBy: hasDiscrepancies ? null : actor.userId,
                },
            });
            for (const line of evaluatedLines) {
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
                await this.auditLogger.log({
                    userId: actor.userId,
                    branchId: actor.branchId,
                    ipAddress,
                    module: 'PROCUREMENT',
                    action: 'GOODS_RECEIPT_DISCREPANCY_PENDING_APPROVAL',
                    entityName: 'GoodsReceipt',
                    entityId: receipt.id,
                    afterData: { receiptNumber, status: receipt.status },
                }, tx);
                return (0, result_1.ok)({
                    id: receipt.id,
                    receiptNumber,
                    status: receipt.status,
                    hasDiscrepancies: true,
                    message: 'Conteo registrado con discrepancias respecto a la OC. Se generó acta pendiente de aprobación gerencial.',
                });
            }
            const posted = await this.postApprovedReceiptInTx(tx, receipt.id, actor, ipAddress);
            if (posted.isErr)
                return (0, result_1.err)(posted.error);
            return (0, result_1.ok)(posted.value);
        });
        return result;
    }
    async approveDiscrepantReceipt(actor, goodsReceiptId, ipAddress) {
        const receipt = await this.prisma.goodsReceipt.findUnique({
            where: { id: goodsReceiptId },
        });
        if (!receipt) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Recepción de mercancía no encontrada.', 404));
        }
        if (receipt.status !== client_1.GoodsReceiptStatus.CON_DISCREPANCIA) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', `La recepción ${receipt.receiptNumber} está en estado ${receipt.status}.`, 409));
        }
        return this.uow.runInTransaction(async (tx) => {
            await tx.goodsReceipt.update({
                where: { id: receipt.id },
                data: {
                    status: client_1.GoodsReceiptStatus.APROBADA,
                    approvedBy: actor.userId,
                },
            });
            await tx.productSerial.updateMany({
                where: { goodsReceiptId: receipt.id, status: 'PENDING_APPROVAL' },
                data: { status: 'IN_STOCK' },
            });
            return this.postApprovedReceiptInTx(tx, receipt.id, actor, ipAddress);
        });
    }
    async postApprovedReceiptInTx(tx, goodsReceiptId, actor, ipAddress) {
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
        const poItemMap = new Map(receipt.purchaseOrder.items.map((i) => [i.productId, i]));
        const marginWarnings = [];
        let payableSubtotal = new decimal_1.Decimal(0);
        let payableTax = new decimal_1.Decimal(0);
        for (const item of receipt.items) {
            const counted = new decimal_1.Decimal(item.countedQtyInBase.toString());
            const landedUnitCost = new decimal_1.Decimal(item.landedUnitCost.toString());
            if (counted.gt(0)) {
                const entryRes = await this.ledger.applyEntry(tx, {
                    productId: item.productId,
                    warehouseId: receipt.warehouseId,
                    quantityInBase: counted,
                    unitCost: landedUnitCost,
                    movementType: client_1.KardexMovementType.COMPRA_RECEPCION,
                    documentType: 'GOODS_RECEIPT',
                    documentId: receipt.id,
                    documentNumber: receipt.receiptNumber,
                    userId: actor.userId,
                    recalculateCpp: true,
                    notes: `Recepción OC ${receipt.purchaseOrder.orderNumber}`,
                });
                if (entryRes.isErr) {
                    return (0, result_1.err)(entryRes.error);
                }
                const salePrice = new decimal_1.Decimal(item.product.baseSalePrice.toString());
                const minMargin = new decimal_1.Decimal((item.product.minMarginPercent ?? item.product.category.minMarginPercent).toString());
                const newAvgCost = entryRes.value.newAverageCost;
                if (salePrice.gt(0)) {
                    const resultingMargin = salePrice
                        .minus(newAvgCost)
                        .dividedBy(salePrice)
                        .times(100);
                    if (resultingMargin.lt(minMargin)) {
                        const divisor = new decimal_1.Decimal(1).minus(minMargin.dividedBy(100));
                        const suggestedPrice = divisor.gt(0)
                            ? newAvgCost.dividedBy(divisor)
                            : newAvgCost.times(1.2);
                        const warning = {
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
                                payload: warning,
                            },
                        });
                    }
                }
                const poItem = poItemMap.get(item.productId);
                if (poItem) {
                    const factor = new decimal_1.Decimal(poItem.factorToBase.toString());
                    const receivedInOrderUom = counted.dividedBy(factor);
                    const nextReceived = new decimal_1.Decimal(poItem.receivedQty.toString()).plus(receivedInOrderUom);
                    await tx.purchaseOrderItem.update({
                        where: { id: poItem.id },
                        data: { receivedQty: nextReceived.toFixed(4) },
                    });
                    const baseCostOnly = new decimal_1.Decimal(poItem.unitPrice.toString()).dividedBy(factor);
                    const lineSub = counted.times(baseCostOnly);
                    const taxPct = item.product.taxRule.isRetention
                        ? new decimal_1.Decimal(0)
                        : new decimal_1.Decimal(item.product.taxRule.ratePercent.toString());
                    payableSubtotal = payableSubtotal.plus(lineSub);
                    payableTax = payableTax.plus(lineSub.times(taxPct).dividedBy(100));
                }
            }
        }
        const updatedPoItems = await tx.purchaseOrderItem.findMany({
            where: { purchaseOrderId: receipt.purchaseOrderId },
        });
        const allCompleted = updatedPoItems.every((i) => new decimal_1.Decimal(i.receivedQty.toString()).gte(new decimal_1.Decimal(i.orderedQty.toString())));
        const nextPoStatus = allCompleted
            ? client_1.PurchaseOrderStatus.RECIBIDA
            : client_1.PurchaseOrderStatus.PARCIALMENTE_RECIBIDA;
        await tx.purchaseOrder.update({
            where: { id: receipt.purchaseOrderId },
            data: { status: nextPoStatus },
        });
        const totalPayable = payableSubtotal
            .plus(payableTax)
            .plus(new decimal_1.Decimal(receipt.freightCost.toString()))
            .plus(new decimal_1.Decimal(receipt.insuranceCost.toString()));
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
        await this.auditLogger.log({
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
        }, tx);
        return (0, result_1.ok)({
            id: receipt.id,
            receiptNumber: receipt.receiptNumber,
            status: client_1.GoodsReceiptStatus.APROBADA,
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
};
exports.ProcurementUseCase = ProcurementUseCase;
exports.ProcurementUseCase = ProcurementUseCase = __decorate([
    (0, common_1.Injectable)(),
    __param(2, (0, common_1.Inject)(ports_1.UNIT_OF_WORK_PORT)),
    __param(3, (0, common_1.Inject)(ports_1.AUDIT_LOGGER_PORT)),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        inventory_ledger_service_1.InventoryLedgerService, Object, Object])
], ProcurementUseCase);
//# sourceMappingURL=procurement.use-case.js.map