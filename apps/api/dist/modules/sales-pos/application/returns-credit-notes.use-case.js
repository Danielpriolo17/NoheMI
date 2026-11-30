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
exports.ReturnsCreditNotesUseCase = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const ports_1 = require("../../../shared/application/ports");
const decimal_1 = require("../../../shared/domain/decimal");
const domain_error_1 = require("../../../shared/domain/domain-error");
const result_1 = require("../../../shared/domain/result");
const prisma_service_1 = require("../../../shared/infra/prisma.service");
const inventory_ledger_service_1 = require("../../inventory/application/inventory-ledger.service");
const fiscal_sequence_service_1 = require("../../security/application/fiscal-sequence.service");
const supervisor_override_use_case_1 = require("../../security/application/supervisor-override.use-case");
let ReturnsCreditNotesUseCase = class ReturnsCreditNotesUseCase {
    prisma;
    ledger;
    fiscalSequence;
    overrideUseCase;
    uow;
    auditLogger;
    constructor(prisma, ledger, fiscalSequence, overrideUseCase, uow, auditLogger) {
        this.prisma = prisma;
        this.ledger = ledger;
        this.fiscalSequence = fiscalSequence;
        this.overrideUseCase = overrideUseCase;
        this.uow = uow;
        this.auditLogger = auditLogger;
    }
    async voidPreTransmissionInvoice(actor, input, ipAddress) {
        const invoice = await this.prisma.invoice.findUnique({
            where: { id: input.invoiceId },
            include: {
                cashShift: true,
                customer: true,
                receivable: true,
                items: {
                    include: {
                        product: { include: { kitComponents: true } },
                    },
                },
                dispatchOrders: true,
            },
        });
        if (!invoice) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Factura no encontrada.', 404));
        }
        if (invoice.status !== client_1.InvoiceStatus.EMITIDA_LOCAL) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', `CB-03: La factura ${invoice.fullNumber} está en estado ${invoice.status}. Tras transmisión fiscal o contingencia debe emitir una Nota Crédito.`, 409));
        }
        if (invoice.cashShift.status !== client_1.CashShiftStatus.ABIERTO) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', 'CB-03: El turno de caja ya fue cerrado. La única vía válida es emitir una Nota Crédito auditable.', 409));
        }
        if (invoice.dispatchOrders.some((d) => d.gatePassBurnedAt !== null)) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', 'La mercancía ya registró salida en portería. Debe procesar una Devolución física con Nota Crédito (RF-17).', 409));
        }
        const verified = await this.overrideUseCase.verifyAndConsume({
            overrideToken: input.supervisorOverrideToken,
            expectedRequesterId: actor.userId,
            expectedActionCode: 'VOID_PRE_TRANSMISSION_INVOICE',
            expectedReferenceId: invoice.id,
        });
        if (verified.isErr)
            return (0, result_1.err)(verified.error);
        return this.uow.runInTransaction(async (tx) => {
            const isCustody = invoice.deliveryMode === client_1.InvoiceDeliveryMode.ENTREGA_PARCIAL_CUSTODIA;
            for (const item of invoice.items) {
                const soldQty = new decimal_1.Decimal(item.soldQtyInBase.toString());
                const unitCost = new decimal_1.Decimal(item.unitCostSnapshot.toString());
                if (isCustody) {
                    if (item.product.isKit) {
                        for (const comp of item.product.kitComponents) {
                            const res = await this.ledger.applyExit(tx, {
                                productId: comp.componentId,
                                warehouseId: item.warehouseId,
                                quantityInBase: new decimal_1.Decimal(comp.quantityInBase.toString()).times(soldQty),
                                movementType: client_1.KardexMovementType.CANCELACION_CUSTODIA,
                                documentType: 'INVOICE_VOID',
                                documentId: invoice.id,
                                documentNumber: invoice.fullNumber,
                                userId: actor.userId,
                                fromCustody: true,
                                allowWhenSalesBlocked: true,
                                notes: `Anulación pre-transmisión: ${input.reason}`,
                            });
                            if (res.isErr)
                                return (0, result_1.err)(res.error);
                        }
                    }
                    else {
                        const res = await this.ledger.applyExit(tx, {
                            productId: item.productId,
                            warehouseId: item.warehouseId,
                            quantityInBase: soldQty,
                            movementType: client_1.KardexMovementType.CANCELACION_CUSTODIA,
                            documentType: 'INVOICE_VOID',
                            documentId: invoice.id,
                            documentNumber: invoice.fullNumber,
                            userId: actor.userId,
                            fromCustody: true,
                            allowWhenSalesBlocked: true,
                            notes: `Anulación pre-transmisión: ${input.reason}`,
                        });
                        if (res.isErr)
                            return (0, result_1.err)(res.error);
                    }
                }
                else {
                    if (item.product.isKit) {
                        for (const comp of item.product.kitComponents) {
                            const res = await this.ledger.applyEntry(tx, {
                                productId: comp.componentId,
                                warehouseId: item.warehouseId,
                                quantityInBase: new decimal_1.Decimal(comp.quantityInBase.toString()).times(soldQty),
                                unitCost,
                                movementType: client_1.KardexMovementType.DEVOLUCION_VENTA_VENDIBLE,
                                documentType: 'INVOICE_VOID',
                                documentId: invoice.id,
                                documentNumber: invoice.fullNumber,
                                userId: actor.userId,
                                recalculateCpp: false,
                                notes: `Anulación pre-transmisión kit: ${input.reason}`,
                            });
                            if (res.isErr)
                                return (0, result_1.err)(res.error);
                        }
                    }
                    else {
                        const res = await this.ledger.applyEntry(tx, {
                            productId: item.productId,
                            warehouseId: item.warehouseId,
                            quantityInBase: soldQty,
                            unitCost,
                            movementType: client_1.KardexMovementType.DEVOLUCION_VENTA_VENDIBLE,
                            documentType: 'INVOICE_VOID',
                            documentId: invoice.id,
                            documentNumber: invoice.fullNumber,
                            userId: actor.userId,
                            recalculateCpp: false,
                            notes: `Anulación pre-transmisión: ${input.reason}`,
                        });
                        if (res.isErr)
                            return (0, result_1.err)(res.error);
                    }
                }
            }
            await tx.productSerial.updateMany({
                where: { invoiceId: invoice.id },
                data: { status: 'IN_STOCK', invoiceId: null },
            });
            if (invoice.receivable) {
                const recBal = new decimal_1.Decimal(invoice.receivable.balanceAmount.toString());
                await tx.accountReceivable.update({
                    where: { id: invoice.receivable.id },
                    data: { balanceAmount: '0.0000', status: 'PAGADA' },
                });
                await tx.customer.update({
                    where: { id: invoice.customerId },
                    data: {
                        creditUsed: decimal_1.Decimal.max(0, new decimal_1.Decimal(invoice.customer.creditUsed.toString()).minus(recBal)).toFixed(4),
                    },
                });
            }
            await tx.invoice.update({
                where: { id: invoice.id },
                data: { status: client_1.InvoiceStatus.ANULADA_PRE_TRANSMISION },
            });
            await this.auditLogger.log({
                userId: actor.userId,
                supervisorId: verified.value.approverId,
                branchId: invoice.branchId,
                terminalId: invoice.terminalId,
                ipAddress,
                module: 'SALES_POS',
                action: 'INVOICE_VOIDED_PRE_TRANSMISSION',
                entityName: 'Invoice',
                entityId: invoice.id,
                beforeData: { status: invoice.status },
                afterData: {
                    status: client_1.InvoiceStatus.ANULADA_PRE_TRANSMISION,
                    reason: input.reason,
                },
            }, tx);
            return (0, result_1.ok)({
                invoiceId: invoice.id,
                fullNumber: invoice.fullNumber,
                status: client_1.InvoiceStatus.ANULADA_PRE_TRANSMISION,
                approvedBySupervisorId: verified.value.approverId,
            });
        });
    }
    async issueCreditNote(actor, input, ipAddress) {
        const invoice = await this.prisma.invoice.findUnique({
            where: { id: input.invoiceId },
            include: {
                customer: true,
                receivable: true,
                items: {
                    include: {
                        product: { include: { kitComponents: true } },
                    },
                },
                creditNotes: { include: { items: true } },
            },
        });
        if (!invoice) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Factura original no encontrada.', 404));
        }
        if (invoice.status === client_1.InvoiceStatus.ANULADA_PRE_TRANSMISION ||
            invoice.status === client_1.InvoiceStatus.CON_NOTA_CREDITO_TOTAL) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', `La factura ${invoice.fullNumber} ya fue anulada o acreditada en su totalidad.`, 409));
        }
        if (input.isCustodyCancelOnly &&
            invoice.deliveryMode !== client_1.InvoiceDeliveryMode.ENTREGA_PARCIAL_CUSTODIA) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'La cancelación de custodia (CB-06) solo aplica a facturas con entrega parcial.', 400));
        }
        if (!input.isCustodyCancelOnly && !input.warehouseVerifiedByUserId) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'RF-17: Se requiere confirmación de inspección física por parte del bodeguero (warehouseVerifiedByUserId) antes de emitir la Nota Crédito.', 400));
        }
        let refundSupervisorId = null;
        if ((input.refundDestination === 'EFECTIVO' ||
            input.refundDestination === 'TRANSFERENCIA') &&
            !actor.canApproveOverride) {
            if (!input.refundOverrideToken) {
                return (0, result_1.err)((0, domain_error_1.domainError)('SUPERVISOR_OVERRIDE_REQUIRED', 'Reembolsos en efectivo o transferencia requieren autorización gerencial (APPROVE_RETURN_REFUND).', 403));
            }
            const verifiedRefund = await this.overrideUseCase.verifyAndConsume({
                overrideToken: input.refundOverrideToken,
                expectedRequesterId: actor.userId,
                expectedActionCode: 'APPROVE_RETURN_REFUND',
                expectedReferenceId: invoice.id,
            });
            if (verifiedRefund.isErr)
                return (0, result_1.err)(verifiedRefund.error);
            refundSupervisorId = verifiedRefund.value.approverId;
        }
        const alreadyReturnedByProduct = new Map();
        for (const cn of invoice.creditNotes) {
            for (const cni of cn.items) {
                const prev = alreadyReturnedByProduct.get(cni.productId) ?? new decimal_1.Decimal(0);
                alreadyReturnedByProduct.set(cni.productId, prev.plus(new decimal_1.Decimal(cni.returnedQty.toString())));
            }
        }
        const itemMap = new Map(invoice.items.map((i) => [i.id, i]));
        const quarantineWarehouse = await this.prisma.warehouse.findFirst({
            where: {
                branchId: invoice.branchId,
                type: client_1.WarehouseType.CUARENTENA_AVERIAS,
                isActive: true,
            },
        });
        return this.uow.runInTransaction(async (tx) => {
            let creditNoteNumber = `NC-${Date.now()}`;
            if (input.creditNoteResolutionId) {
                const seq = await this.fiscalSequence.allocateNext(tx, input.creditNoteResolutionId);
                if (seq.isErr)
                    return (0, result_1.err)(seq.error);
                creditNoteNumber = seq.value.fullNumber;
            }
            let totalCreditAmount = new decimal_1.Decimal(0);
            const preparedCnItems = [];
            for (const reqItem of input.items) {
                const invItem = itemMap.get(reqItem.invoiceItemId);
                if (!invItem) {
                    return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `El ítem ${reqItem.invoiceItemId} no pertenece a la factura ${invoice.fullNumber}.`, 400));
                }
                const returnQty = new decimal_1.Decimal(reqItem.returnQtyInBase);
                if (returnQty.lte(0)) {
                    return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'La cantidad a devolver debe ser mayor a cero.', 400));
                }
                if (invItem.product.isKit && !returnQty.isInteger()) {
                    return (0, result_1.err)((0, domain_error_1.domainError)('KIT_PARTIAL_RETURN_FORBIDDEN', `CB-06: No se permite devolución fraccionada de componentes de un Kit (${invItem.product.sku}). Debe devolver el kit completo.`, 422));
                }
                const prevReturned = alreadyReturnedByProduct.get(invItem.productId) ?? new decimal_1.Decimal(0);
                if (input.isCustodyCancelOnly) {
                    const custodyPending = new decimal_1.Decimal(invItem.custodyPendingInBase.toString());
                    if (returnQty.gt(custodyPending)) {
                        return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `CB-06: Solo puede cancelar hasta ${custodyPending.toFixed(4)} unidades pendientes en custodia para ${invItem.product.sku}.`, 400));
                    }
                }
                else {
                    const delivered = new decimal_1.Decimal(invItem.deliveredQtyInBase.toString());
                    const maxReturnable = delivered.minus(prevReturned);
                    if (returnQty.gt(maxReturnable)) {
                        return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `RF-17: La cantidad a devolver (${returnQty.toFixed(4)}) supera lo efectivamente entregado y disponible (${maxReturnable.toFixed(4)}) para ${invItem.product.sku}.`, 400));
                    }
                }
                const soldInBase = new decimal_1.Decimal(invItem.soldQtyInBase.toString());
                const unitRefund = new decimal_1.Decimal(invItem.lineTotal.toString()).dividedBy(soldInBase);
                const lineTotal = unitRefund.times(returnQty);
                totalCreditAmount = totalCreditAmount.plus(lineTotal);
                preparedCnItems.push({
                    invItem,
                    returnQty,
                    returnToDamaged: Boolean(reqItem.returnToDamaged),
                    unitRefund,
                    lineTotal,
                });
            }
            const creditNote = await tx.creditNote.create({
                data: {
                    creditNoteNumber,
                    invoiceId: invoice.id,
                    reason: input.reason.trim(),
                    isCustodyCancelOnly: input.isCustodyCancelOnly,
                    warehouseVerifiedBy: input.warehouseVerifiedByUserId ?? null,
                    approvedBy: refundSupervisorId ?? actor.userId,
                    refundDestination: input.refundDestination,
                    totalAmount: totalCreditAmount.toFixed(4),
                },
            });
            for (const item of preparedCnItems) {
                const { invItem, returnQty, returnToDamaged } = item;
                const unitCost = new decimal_1.Decimal(invItem.unitCostSnapshot.toString());
                await tx.creditNoteItem.create({
                    data: {
                        creditNoteId: creditNote.id,
                        productId: invItem.productId,
                        returnedQty: returnQty.toFixed(4),
                        returnToDamaged,
                        unitRefund: item.unitRefund.toFixed(4),
                        lineTotal: item.lineTotal.toFixed(4),
                    },
                });
                if (input.isCustodyCancelOnly) {
                    if (invItem.product.isKit) {
                        for (const comp of invItem.product.kitComponents) {
                            const res = await this.ledger.applyExit(tx, {
                                productId: comp.componentId,
                                warehouseId: invItem.warehouseId,
                                quantityInBase: new decimal_1.Decimal(comp.quantityInBase.toString()).times(returnQty),
                                movementType: client_1.KardexMovementType.CANCELACION_CUSTODIA,
                                documentType: 'CREDIT_NOTE',
                                documentId: creditNote.id,
                                documentNumber: creditNoteNumber,
                                userId: actor.userId,
                                fromCustody: true,
                                allowWhenSalesBlocked: true,
                                notes: `Cancelación custodia CB-06 — ${input.reason}`,
                            });
                            if (res.isErr)
                                return (0, result_1.err)(res.error);
                        }
                    }
                    else {
                        const res = await this.ledger.applyExit(tx, {
                            productId: invItem.productId,
                            warehouseId: invItem.warehouseId,
                            quantityInBase: returnQty,
                            movementType: client_1.KardexMovementType.CANCELACION_CUSTODIA,
                            documentType: 'CREDIT_NOTE',
                            documentId: creditNote.id,
                            documentNumber: creditNoteNumber,
                            userId: actor.userId,
                            fromCustody: true,
                            allowWhenSalesBlocked: true,
                            notes: `Cancelación custodia CB-06 — ${input.reason}`,
                        });
                        if (res.isErr)
                            return (0, result_1.err)(res.error);
                    }
                    await tx.invoiceItem.update({
                        where: { id: invItem.id },
                        data: {
                            custodyPendingInBase: new decimal_1.Decimal(invItem.custodyPendingInBase.toString())
                                .minus(returnQty)
                                .toFixed(4),
                        },
                    });
                }
                else {
                    const targetWarehouseId = returnToDamaged && quarantineWarehouse
                        ? quarantineWarehouse.id
                        : invItem.warehouseId;
                    const movementType = returnToDamaged
                        ? client_1.KardexMovementType.DEVOLUCION_VENTA_AVERIA
                        : client_1.KardexMovementType.DEVOLUCION_VENTA_VENDIBLE;
                    if (invItem.product.isKit) {
                        for (const comp of invItem.product.kitComponents) {
                            const res = await this.ledger.applyEntry(tx, {
                                productId: comp.componentId,
                                warehouseId: targetWarehouseId,
                                quantityInBase: new decimal_1.Decimal(comp.quantityInBase.toString()).times(returnQty),
                                unitCost,
                                movementType,
                                documentType: 'CREDIT_NOTE',
                                documentId: creditNote.id,
                                documentNumber: creditNoteNumber,
                                userId: actor.userId,
                                recalculateCpp: false,
                                notes: `Devolución kit NC ${creditNoteNumber}`,
                            });
                            if (res.isErr)
                                return (0, result_1.err)(res.error);
                        }
                    }
                    else {
                        const res = await this.ledger.applyEntry(tx, {
                            productId: invItem.productId,
                            warehouseId: targetWarehouseId,
                            quantityInBase: returnQty,
                            unitCost,
                            movementType,
                            documentType: 'CREDIT_NOTE',
                            documentId: creditNote.id,
                            documentNumber: creditNoteNumber,
                            userId: actor.userId,
                            recalculateCpp: false,
                            notes: `Devolución NC ${creditNoteNumber} (${returnToDamaged ? 'Avería/Cuarentena' : 'Vendible'})`,
                        });
                        if (res.isErr)
                            return (0, result_1.err)(res.error);
                    }
                }
            }
            if (input.refundDestination === 'CARTERA' && invoice.receivable) {
                const currentBal = new decimal_1.Decimal(invoice.receivable.balanceAmount.toString());
                const appliedToAr = decimal_1.Decimal.min(currentBal, totalCreditAmount);
                const nextBal = currentBal.minus(appliedToAr);
                await tx.accountReceivable.update({
                    where: { id: invoice.receivable.id },
                    data: {
                        balanceAmount: nextBal.toFixed(4),
                        status: nextBal.lte(0) ? 'PAGADA' : 'PARCIAL',
                    },
                });
                const excessToAdvance = totalCreditAmount.minus(appliedToAr);
                await tx.customer.update({
                    where: { id: invoice.customerId },
                    data: {
                        creditUsed: decimal_1.Decimal.max(0, new decimal_1.Decimal(invoice.customer.creditUsed.toString()).minus(appliedToAr)).toFixed(4),
                        ...(excessToAdvance.gt(0)
                            ? {
                                advanceBalance: new decimal_1.Decimal(invoice.customer.advanceBalance.toString())
                                    .plus(excessToAdvance)
                                    .toFixed(4),
                            }
                            : {}),
                    },
                });
            }
            else if (input.refundDestination === 'SALDO_A_FAVOR') {
                await tx.customer.update({
                    where: { id: invoice.customerId },
                    data: {
                        advanceBalance: new decimal_1.Decimal(invoice.customer.advanceBalance.toString())
                            .plus(totalCreditAmount)
                            .toFixed(4),
                    },
                });
            }
            const totalCreditedSoFar = invoice.creditNotes
                .reduce((acc, cn) => acc.plus(new decimal_1.Decimal(cn.totalAmount.toString())), new decimal_1.Decimal(0))
                .plus(totalCreditAmount);
            const nextInvoiceStatus = totalCreditedSoFar.gte(new decimal_1.Decimal(invoice.grandTotal.toString()).minus(new decimal_1.Decimal('0.01')))
                ? client_1.InvoiceStatus.CON_NOTA_CREDITO_TOTAL
                : client_1.InvoiceStatus.CON_NOTA_CREDITO_PARCIAL;
            await tx.invoice.update({
                where: { id: invoice.id },
                data: { status: nextInvoiceStatus },
            });
            await tx.outboxEvent.create({
                data: {
                    eventType: 'CREDIT_NOTE_ISSUED',
                    aggregateId: creditNote.id,
                    payload: {
                        creditNoteNumber,
                        invoiceId: invoice.id,
                        sellerId: invoice.sellerId,
                        totalAmount: totalCreditAmount.toFixed(4),
                        refundDestination: input.refundDestination,
                    },
                },
            });
            await this.auditLogger.log({
                userId: actor.userId,
                supervisorId: refundSupervisorId,
                branchId: invoice.branchId,
                ipAddress,
                module: 'SALES_RETURNS',
                action: 'CREDIT_NOTE_ISSUED',
                entityName: 'CreditNote',
                entityId: creditNote.id,
                afterData: {
                    creditNoteNumber,
                    invoiceNumber: invoice.fullNumber,
                    totalAmount: totalCreditAmount.toFixed(4),
                    isCustodyCancelOnly: input.isCustodyCancelOnly,
                    refundDestination: input.refundDestination,
                },
            }, tx);
            return (0, result_1.ok)({
                creditNoteId: creditNote.id,
                creditNoteNumber,
                invoiceId: invoice.id,
                invoiceNumber: invoice.fullNumber,
                invoiceStatus: nextInvoiceStatus,
                totalAmount: totalCreditAmount.toFixed(4),
                refundDestination: input.refundDestination,
                isCustodyCancelOnly: input.isCustodyCancelOnly,
            });
        });
    }
};
exports.ReturnsCreditNotesUseCase = ReturnsCreditNotesUseCase;
exports.ReturnsCreditNotesUseCase = ReturnsCreditNotesUseCase = __decorate([
    (0, common_1.Injectable)(),
    __param(4, (0, common_1.Inject)(ports_1.UNIT_OF_WORK_PORT)),
    __param(5, (0, common_1.Inject)(ports_1.AUDIT_LOGGER_PORT)),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        inventory_ledger_service_1.InventoryLedgerService,
        fiscal_sequence_service_1.FiscalSequenceService,
        supervisor_override_use_case_1.SupervisorOverrideUseCase, Object, Object])
], ReturnsCreditNotesUseCase);
//# sourceMappingURL=returns-credit-notes.use-case.js.map