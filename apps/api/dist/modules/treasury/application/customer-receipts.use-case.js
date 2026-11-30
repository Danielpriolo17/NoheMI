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
exports.CustomerReceiptsUseCase = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const ports_1 = require("../../../shared/application/ports");
const decimal_1 = require("../../../shared/domain/decimal");
const domain_error_1 = require("../../../shared/domain/domain-error");
const result_1 = require("../../../shared/domain/result");
const prisma_service_1 = require("../../../shared/infra/prisma.service");
let CustomerReceiptsUseCase = class CustomerReceiptsUseCase {
    prisma;
    uow;
    auditLogger;
    constructor(prisma, uow, auditLogger) {
        this.prisma = prisma;
        this.uow = uow;
        this.auditLogger = auditLogger;
    }
    async registerReceipt(actor, input, ipAddress) {
        const amount = new decimal_1.Decimal(input.amount);
        const retention = new decimal_1.Decimal(input.retentionAmount ?? 0);
        if (amount.lte(0) || retention.isNegative()) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'Monto de recaudo o retención inválido.', 400));
        }
        if (input.paymentMethod === client_1.PaymentMethod.TRANSFERENCIA &&
            !input.referenceNumber?.trim()) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'Los recaudos por transferencia requieren número de referencia único.', 400));
        }
        const customer = await this.prisma.customer.findUnique({
            where: { id: input.customerId },
        });
        if (!customer || !customer.isActive) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Cliente no encontrado o inactivo.', 404));
        }
        if (input.referenceNumber?.trim()) {
            const dup = await this.prisma.customerReceipt.findUnique({
                where: { referenceNumber: input.referenceNumber.trim() },
            });
            if (dup) {
                return (0, result_1.err)((0, domain_error_1.domainError)('DUPLICATE_PAYMENT_REFERENCE', `La referencia bancaria '${input.referenceNumber}' ya fue registrada en otro recibo.`, 409));
            }
        }
        const receiptNumber = `RC-${Date.now()}`;
        const totalCreditPower = amount.plus(retention);
        return this.uow.runInTransaction(async (tx) => {
            const receipt = await tx.customerReceipt.create({
                data: {
                    receiptNumber,
                    customerId: customer.id,
                    cashShiftId: input.cashShiftId ?? null,
                    paymentMethod: input.paymentMethod,
                    amount: amount.toFixed(4),
                    retentionAmount: retention.toFixed(4),
                    isAdvance: Boolean(input.isAdvance),
                    referenceNumber: input.referenceNumber?.trim() ?? null,
                    createdBy: actor.userId,
                },
            });
            const appliedSummary = [];
            let creditReleased = new decimal_1.Decimal(0);
            let addedToAdvance = new decimal_1.Decimal(0);
            if (input.isAdvance) {
                addedToAdvance = totalCreditPower;
            }
            else {
                let remainingToApply = totalCreditPower;
                const openReceivables = await tx.accountReceivable.findMany({
                    where: {
                        customerId: customer.id,
                        status: { in: ['PENDIENTE', 'PARCIAL', 'VENCIDA'] },
                        balanceAmount: { gt: 0 },
                        ...(input.allocations && input.allocations.length > 0
                            ? {
                                id: {
                                    in: input.allocations.map((a) => a.accountReceivableId),
                                },
                            }
                            : {}),
                    },
                    orderBy: { dueDate: 'asc' },
                });
                const requestedMap = new Map((input.allocations ?? []).map((a) => [
                    a.accountReceivableId,
                    new decimal_1.Decimal(a.amount),
                ]));
                for (const ar of openReceivables) {
                    if (remainingToApply.lte(0))
                        break;
                    const currentBal = new decimal_1.Decimal(ar.balanceAmount.toString());
                    const cap = requestedMap.size > 0
                        ? decimal_1.Decimal.min(requestedMap.get(ar.id) ?? new decimal_1.Decimal(0), remainingToApply)
                        : remainingToApply;
                    const toApply = decimal_1.Decimal.min(currentBal, cap);
                    if (toApply.lte(0))
                        continue;
                    const nextBal = currentBal.minus(toApply);
                    const nextStatus = nextBal.lte(0) ? 'PAGADA' : 'PARCIAL';
                    await tx.accountReceivable.update({
                        where: { id: ar.id },
                        data: {
                            balanceAmount: nextBal.toFixed(4),
                            status: nextStatus,
                        },
                    });
                    remainingToApply = remainingToApply.minus(toApply);
                    creditReleased = creditReleased.plus(toApply);
                    appliedSummary.push({
                        accountReceivableId: ar.id,
                        invoiceId: ar.invoiceId,
                        appliedAmount: toApply.toFixed(4),
                        remainingBalance: nextBal.toFixed(4),
                        newStatus: nextStatus,
                    });
                }
                if (remainingToApply.gt(0)) {
                    addedToAdvance = remainingToApply;
                }
            }
            const graceCutoff = new Date();
            graceCutoff.setDate(graceCutoff.getDate() - customer.gracePeriodDays);
            const stillOverdueCount = await tx.accountReceivable.count({
                where: {
                    customerId: customer.id,
                    status: { in: ['PENDIENTE', 'PARCIAL', 'VENCIDA'] },
                    balanceAmount: { gt: 0 },
                    dueDate: { lt: graceCutoff },
                },
            });
            const nextCreditUsed = decimal_1.Decimal.max(0, new decimal_1.Decimal(customer.creditUsed.toString()).minus(creditReleased));
            const nextAdvanceBalance = new decimal_1.Decimal(customer.advanceBalance.toString()).plus(addedToAdvance);
            await tx.customer.update({
                where: { id: customer.id },
                data: {
                    creditUsed: nextCreditUsed.toFixed(4),
                    advanceBalance: nextAdvanceBalance.toFixed(4),
                    isBlockedForOverdue: stillOverdueCount > 0,
                },
            });
            await tx.outboxEvent.create({
                data: {
                    eventType: 'CUSTOMER_RECEIPT_POSTED',
                    aggregateId: receipt.id,
                    payload: {
                        receiptNumber,
                        customerId: customer.id,
                        amount: amount.toFixed(4),
                        appliedSummary,
                    },
                },
            });
            await this.auditLogger.log({
                userId: actor.userId,
                branchId: actor.branchId,
                ipAddress,
                module: 'TREASURY',
                action: input.isAdvance
                    ? 'CUSTOMER_ADVANCE_RECORDED'
                    : 'CUSTOMER_RECEIPT_APPLIED',
                entityName: 'CustomerReceipt',
                entityId: receipt.id,
                afterData: {
                    receiptNumber,
                    amount: amount.toFixed(4),
                    creditReleased: creditReleased.toFixed(4),
                    addedToAdvance: addedToAdvance.toFixed(4),
                    unblockedFromOverdue: customer.isBlockedForOverdue && stillOverdueCount === 0,
                },
            }, tx);
            return (0, result_1.ok)({
                receiptId: receipt.id,
                receiptNumber,
                customerId: customer.id,
                amount: amount.toFixed(4),
                retentionAmount: retention.toFixed(4),
                creditReleased: creditReleased.toFixed(4),
                addedToAdvance: addedToAdvance.toFixed(4),
                newCreditUsed: nextCreditUsed.toFixed(4),
                newAdvanceBalance: nextAdvanceBalance.toFixed(4),
                isBlockedForOverdue: stillOverdueCount > 0,
                allocations: appliedSummary,
            });
        });
    }
};
exports.CustomerReceiptsUseCase = CustomerReceiptsUseCase;
exports.CustomerReceiptsUseCase = CustomerReceiptsUseCase = __decorate([
    (0, common_1.Injectable)(),
    __param(1, (0, common_1.Inject)(ports_1.UNIT_OF_WORK_PORT)),
    __param(2, (0, common_1.Inject)(ports_1.AUDIT_LOGGER_PORT)),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService, Object, Object])
], CustomerReceiptsUseCase);
//# sourceMappingURL=customer-receipts.use-case.js.map