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
exports.CustodyUseCase = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const ports_1 = require("../../../shared/application/ports");
const decimal_1 = require("../../../shared/domain/decimal");
const domain_error_1 = require("../../../shared/domain/domain-error");
const result_1 = require("../../../shared/domain/result");
const prisma_service_1 = require("../../../shared/infra/prisma.service");
const inventory_ledger_service_1 = require("../../inventory/application/inventory-ledger.service");
let CustodyUseCase = class CustodyUseCase {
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
    async issuePartialDeliveryVoucher(actor, input, ipAddress) {
        const invoice = await this.prisma.invoice.findUnique({
            where: { id: input.invoiceId },
            include: {
                customer: true,
                items: {
                    include: {
                        product: {
                            include: {
                                kitComponents: true,
                            },
                        },
                    },
                },
            },
        });
        if (!invoice) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Factura no encontrada.', 404));
        }
        if (invoice.deliveryMode !== client_1.InvoiceDeliveryMode.ENTREGA_PARCIAL_CUSTODIA) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `La factura ${invoice.fullNumber} no corresponde a modalidad de entrega parcial / custodia.`, 400));
        }
        if (invoice.status === client_1.InvoiceStatus.ANULADA_PRE_TRANSMISION ||
            invoice.status === client_1.InvoiceStatus.CON_NOTA_CREDITO_TOTAL) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', `La factura ${invoice.fullNumber} está anulada o totalmente acreditada.`, 409));
        }
        const authorizedList = Array.isArray(invoice.customer.authorizedPickups)
            ? invoice.customer.authorizedPickups
            : [];
        if (authorizedList.length > 0) {
            const cleanDoc = input.pickedUpByDoc.trim().toUpperCase();
            const isAuthorized = cleanDoc === invoice.customer.taxId.trim().toUpperCase() ||
                authorizedList.some((a) => a.documentNumber.trim().toUpperCase() === cleanDoc);
            if (!isAuthorized) {
                return (0, result_1.err)((0, domain_error_1.domainError)('FORBIDDEN', `La identificación '${input.pickedUpByDoc}' no figura como persona autorizada para retirar material de ${invoice.customer.fullName}.`, 403));
            }
        }
        const itemMap = new Map(invoice.items.map((i) => [i.id, i]));
        const voucherNumber = `VAL-${Date.now()}`;
        return this.uow.runInTransaction(async (tx) => {
            const voucher = await tx.custodyDeliveryVoucher.create({
                data: {
                    voucherNumber,
                    invoiceId: invoice.id,
                    pickedUpByName: input.pickedUpByName.trim(),
                    pickedUpByDoc: input.pickedUpByDoc.trim(),
                    signatureUrl: input.signatureUrl?.trim() ?? null,
                    dispatchedBy: actor.userId,
                },
            });
            const deliveredSummary = [];
            for (const reqItem of input.items) {
                const invItem = itemMap.get(reqItem.invoiceItemId);
                if (!invItem) {
                    return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `El ítem ${reqItem.invoiceItemId} no pertenece a la factura ${invoice.fullNumber}.`, 400));
                }
                const qtyNow = new decimal_1.Decimal(reqItem.qtyInBase);
                const pending = new decimal_1.Decimal(invItem.custodyPendingInBase.toString());
                if (qtyNow.lte(0) || qtyNow.gt(pending)) {
                    return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `Cantidad a retirar (${qtyNow.toFixed(4)}) excede el saldo en custodia (${pending.toFixed(4)}) para SKU ${invItem.product.sku}.`, 400));
                }
                if (invItem.product.isKit) {
                    for (const comp of invItem.product.kitComponents) {
                        const compQty = new decimal_1.Decimal(comp.quantityInBase.toString()).times(qtyNow);
                        const exitRes = await this.ledger.applyExit(tx, {
                            productId: comp.componentId,
                            warehouseId: invItem.warehouseId,
                            quantityInBase: compQty,
                            movementType: client_1.KardexMovementType.ENTREGA_CUSTODIA,
                            documentType: 'CUSTODY_VOUCHER',
                            documentId: voucher.id,
                            documentNumber: voucherNumber,
                            userId: actor.userId,
                            fromCustody: true,
                            allowWhenSalesBlocked: true,
                            notes: `Retiro parcial kit factura ${invoice.fullNumber}`,
                        });
                        if (exitRes.isErr)
                            return (0, result_1.err)(exitRes.error);
                    }
                }
                else {
                    const exitRes = await this.ledger.applyExit(tx, {
                        productId: invItem.productId,
                        warehouseId: invItem.warehouseId,
                        quantityInBase: qtyNow,
                        movementType: client_1.KardexMovementType.ENTREGA_CUSTODIA,
                        documentType: 'CUSTODY_VOUCHER',
                        documentId: voucher.id,
                        documentNumber: voucherNumber,
                        userId: actor.userId,
                        fromCustody: true,
                        allowWhenSalesBlocked: true,
                        notes: `Retiro parcial factura ${invoice.fullNumber} — Retira: ${input.pickedUpByName}`,
                    });
                    if (exitRes.isErr)
                        return (0, result_1.err)(exitRes.error);
                }
                const nextDelivered = new decimal_1.Decimal(invItem.deliveredQtyInBase.toString()).plus(qtyNow);
                const nextPending = pending.minus(qtyNow);
                await tx.invoiceItem.update({
                    where: { id: invItem.id },
                    data: {
                        deliveredQtyInBase: nextDelivered.toFixed(4),
                        custodyPendingInBase: nextPending.toFixed(4),
                    },
                });
                await tx.custodyDeliveryItem.create({
                    data: {
                        voucherId: voucher.id,
                        invoiceItemId: invItem.id,
                        productId: invItem.productId,
                        qtyInBase: qtyNow.toFixed(4),
                    },
                });
                deliveredSummary.push({
                    invoiceItemId: invItem.id,
                    sku: invItem.product.sku,
                    deliveredNow: qtyNow.toFixed(4),
                    remainingCustody: nextPending.toFixed(4),
                });
            }
            await this.auditLogger.log({
                userId: actor.userId,
                branchId: actor.branchId,
                ipAddress,
                module: 'SALES_CUSTODY',
                action: 'CUSTODY_PARTIAL_VOUCHER_ISSUED',
                entityName: 'CustodyDeliveryVoucher',
                entityId: voucher.id,
                afterData: {
                    voucherNumber,
                    invoiceNumber: invoice.fullNumber,
                    pickedUpByDoc: voucher.pickedUpByDoc,
                    deliveredSummary,
                },
            }, tx);
            return (0, result_1.ok)({
                voucherId: voucher.id,
                voucherNumber,
                invoiceId: invoice.id,
                invoiceNumber: invoice.fullNumber,
                pickedUpByName: voucher.pickedUpByName,
                pickedUpByDoc: voucher.pickedUpByDoc,
                items: deliveredSummary,
            });
        });
    }
    async getPendingCustodyReport(params) {
        const policyDays = params.maxStorageDays ?? 30;
        const invoices = await this.prisma.invoice.findMany({
            where: {
                deliveryMode: client_1.InvoiceDeliveryMode.ENTREGA_PARCIAL_CUSTODIA,
                status: {
                    notIn: [
                        client_1.InvoiceStatus.ANULADA_PRE_TRANSMISION,
                        client_1.InvoiceStatus.CON_NOTA_CREDITO_TOTAL,
                    ],
                },
                ...(params.customerId ? { customerId: params.customerId } : {}),
                items: {
                    some: {
                        custodyPendingInBase: { gt: 0 },
                    },
                },
            },
            include: {
                customer: { select: { id: true, taxId: true, fullName: true, phone: true } },
                items: {
                    where: { custodyPendingInBase: { gt: 0 } },
                    include: {
                        product: { select: { id: true, sku: true, name: true } },
                    },
                },
            },
            orderBy: { issuedAt: 'asc' },
        });
        const nowMs = Date.now();
        const msPerDay = 1000 * 60 * 60 * 24;
        return invoices.map((inv) => {
            const storageDays = Math.floor((nowMs - inv.issuedAt.getTime()) / msPerDay);
            return {
                invoiceId: inv.id,
                fullNumber: inv.fullNumber,
                issuedAt: inv.issuedAt.toISOString(),
                storageDays,
                exceedsStoragePolicy: storageDays > policyDays,
                customer: inv.customer,
                pendingItems: inv.items.map((item) => ({
                    invoiceItemId: item.id,
                    productId: item.productId,
                    sku: item.product.sku,
                    productName: item.product.name,
                    warehouseId: item.warehouseId,
                    soldQtyInBase: item.soldQtyInBase.toString(),
                    deliveredQtyInBase: item.deliveredQtyInBase.toString(),
                    custodyPendingInBase: item.custodyPendingInBase.toString(),
                })),
            };
        });
    }
};
exports.CustodyUseCase = CustodyUseCase;
exports.CustodyUseCase = CustodyUseCase = __decorate([
    (0, common_1.Injectable)(),
    __param(2, (0, common_1.Inject)(ports_1.UNIT_OF_WORK_PORT)),
    __param(3, (0, common_1.Inject)(ports_1.AUDIT_LOGGER_PORT)),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        inventory_ledger_service_1.InventoryLedgerService, Object, Object])
], CustodyUseCase);
//# sourceMappingURL=custody.use-case.js.map