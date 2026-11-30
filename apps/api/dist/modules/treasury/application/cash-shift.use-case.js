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
var CashShiftUseCase_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.CashShiftUseCase = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const ports_1 = require("../../../shared/application/ports");
const decimal_1 = require("../../../shared/domain/decimal");
const domain_error_1 = require("../../../shared/domain/domain-error");
const result_1 = require("../../../shared/domain/result");
const prisma_service_1 = require("../../../shared/infra/prisma.service");
const security_ports_1 = require("../../security/domain/security.ports");
let CashShiftUseCase = class CashShiftUseCase {
    static { CashShiftUseCase_1 = this; }
    prisma;
    uow;
    auditLogger;
    securityRepo;
    hasher;
    static DEFAULT_DISCREPANCY_TOLERANCE = 5000;
    constructor(prisma, uow, auditLogger, securityRepo, hasher) {
        this.prisma = prisma;
        this.uow = uow;
        this.auditLogger = auditLogger;
        this.securityRepo = securityRepo;
        this.hasher = hasher;
    }
    async openShift(actor, input, ipAddress) {
        const openingFloat = new decimal_1.Decimal(input.openingFloat);
        if (openingFloat.isNegative()) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'La base inicial de caja no puede ser negativa.', 400));
        }
        const [terminal, activeOnTerminal, activeForCashier] = await Promise.all([
            this.prisma.posTerminal.findUnique({ where: { id: input.terminalId } }),
            this.prisma.cashShift.findFirst({
                where: { terminalId: input.terminalId, status: client_1.CashShiftStatus.ABIERTO },
            }),
            this.prisma.cashShift.findFirst({
                where: { cashierId: actor.userId, status: client_1.CashShiftStatus.ABIERTO },
            }),
        ]);
        if (!terminal || !terminal.isActive) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Terminal POS no encontrada o inactiva.', 404));
        }
        if (activeOnTerminal) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', `La terminal ${terminal.code} ya tiene un turno abierto (${activeOnTerminal.id}).`, 409));
        }
        if (activeForCashier) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', `El cajero ${actor.username} ya tiene un turno activo en otra terminal (${activeForCashier.id}).`, 409));
        }
        const shift = await this.prisma.cashShift.create({
            data: {
                branchId: terminal.branchId,
                terminalId: terminal.id,
                cashierId: actor.userId,
                status: client_1.CashShiftStatus.ABIERTO,
                openingFloat: openingFloat.toFixed(4),
            },
            include: {
                terminal: { select: { code: true, name: true, maxCashAllowed: true } },
            },
        });
        await this.auditLogger.log({
            userId: actor.userId,
            branchId: terminal.branchId,
            terminalId: terminal.id,
            ipAddress,
            module: 'TREASURY',
            action: 'CASH_SHIFT_OPENED',
            entityName: 'CashShift',
            entityId: shift.id,
            afterData: {
                terminalCode: terminal.code,
                openingFloat: shift.openingFloat.toString(),
            },
        });
        return (0, result_1.ok)({
            id: shift.id,
            terminalId: shift.terminalId,
            terminalCode: shift.terminal.code,
            terminalName: shift.terminal.name,
            status: shift.status,
            openingFloat: shift.openingFloat.toString(),
            maxCashAllowed: shift.terminal.maxCashAllowed.toString(),
            openedAt: shift.openedAt.toISOString(),
        });
    }
    async getShiftSafetyStatus(actor, cashShiftId) {
        const shift = await this.prisma.cashShift.findUnique({
            where: { id: cashShiftId },
            include: {
                terminal: { select: { code: true, name: true, maxCashAllowed: true } },
                drops: true,
            },
        });
        if (!shift) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Turno de caja no encontrado.', 404));
        }
        if (!actor.canViewCashExpected && shift.cashierId !== actor.userId) {
            return (0, result_1.err)((0, domain_error_1.domainError)('FORBIDDEN', 'Solo puede consultar su propio turno de caja.', 403));
        }
        const expected = await this.computeTheoreticalTotals(shift.id);
        const maxCash = new decimal_1.Decimal(shift.terminal.maxCashAllowed.toString());
        const cashDropAlertRequired = shift.status === client_1.CashShiftStatus.ABIERTO &&
            maxCash.gt(0) &&
            expected.expectedCash.gt(maxCash);
        const totalDrops = shift.drops.reduce((acc, d) => acc.plus(new decimal_1.Decimal(d.amount.toString())), new decimal_1.Decimal(0));
        return (0, result_1.ok)({
            cashShiftId: shift.id,
            terminalCode: shift.terminal.code,
            status: shift.status,
            openingFloat: shift.openingFloat.toString(),
            totalDrops: totalDrops.toFixed(4),
            dropsCount: shift.drops.length,
            maxCashAllowed: maxCash.toFixed(4),
            cashDropAlertRequired,
            expectedCash: expected.expectedCash.toFixed(4),
            expectedCards: expected.expectedCards.toFixed(4),
            expectedTransfers: expected.expectedTransfers.toFixed(4),
            expectedChecks: expected.expectedChecks.toFixed(4),
        });
    }
    async registerCashDrop(actor, input, ipAddress) {
        const amount = new decimal_1.Decimal(input.amount);
        if (amount.lte(0)) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'El monto de la sangría debe ser mayor a cero.', 400));
        }
        const shift = await this.prisma.cashShift.findUnique({
            where: { id: input.cashShiftId },
            include: { terminal: true },
        });
        if (!shift) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Turno de caja no encontrado.', 404));
        }
        if (shift.status !== client_1.CashShiftStatus.ABIERTO) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CASH_SHIFT_ALREADY_CLOSED', 'No se pueden registrar sangrías sobre un turno ya cerrado.', 409));
        }
        const receiver = await this.securityRepo.findByUsername(input.receiverUsername.trim());
        if (!receiver ||
            !receiver.isActive ||
            !receiver.role.canApproveOverride ||
            !receiver.supervisorPinHash) {
            return (0, result_1.err)((0, domain_error_1.domainError)('INVALID_SUPERVISOR_PIN', 'El receptor de la sangría debe ser un Tesorero o Administrador activo con PIN configurado.', 403));
        }
        if (receiver.id === actor.userId && receiver.role.code !== 'ADMIN_GERENCIA') {
            return (0, result_1.err)((0, domain_error_1.domainError)('FORBIDDEN', 'Segregación de funciones: el mismo cajero no puede confirmar la recepción de su propia sangría.', 403));
        }
        const pinValid = await this.hasher.verify(receiver.supervisorPinHash, input.receiverPin);
        if (!pinValid) {
            return (0, result_1.err)((0, domain_error_1.domainError)('INVALID_SUPERVISOR_PIN', 'PIN del receptor de sangría incorrecto.', 401));
        }
        const drop = await this.prisma.cashDrop.create({
            data: {
                cashShiftId: shift.id,
                amount: amount.toFixed(4),
                destination: input.destination,
                handedBy: actor.userId,
                receivedBy: receiver.id,
            },
        });
        await this.auditLogger.log({
            userId: actor.userId,
            supervisorId: receiver.id,
            branchId: shift.branchId,
            terminalId: shift.terminalId,
            ipAddress,
            module: 'TREASURY',
            action: 'CASH_DROP_RECORDED',
            entityName: 'CashDrop',
            entityId: drop.id,
            afterData: {
                cashShiftId: shift.id,
                amount: drop.amount.toString(),
                destination: drop.destination,
                receivedBy: receiver.username,
            },
        });
        return (0, result_1.ok)({
            dropId: drop.id,
            cashShiftId: shift.id,
            terminalCode: shift.terminal.code,
            amount: drop.amount.toString(),
            destination: drop.destination,
            handedBy: actor.fullName,
            receivedBy: receiver.fullName,
            createdAt: drop.createdAt.toISOString(),
        });
    }
    async closeShiftBlind(actor, input, ipAddress) {
        const shift = await this.prisma.cashShift.findUnique({
            where: { id: input.cashShiftId },
            include: { terminal: true },
        });
        if (!shift) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Turno de caja no encontrado.', 404));
        }
        if (shift.status !== client_1.CashShiftStatus.ABIERTO) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CASH_SHIFT_ALREADY_CLOSED', 'Este turno de caja ya fue cerrado y bloqueado.', 409));
        }
        if (!actor.canViewCashExpected && shift.cashierId !== actor.userId) {
            return (0, result_1.err)((0, domain_error_1.domainError)('FORBIDDEN', 'Un cajero solo puede ejecutar el arqueo de su propio turno.', 403));
        }
        let declaredCash = new decimal_1.Decimal(0);
        const preparedDenoms = input.denominations.map((d) => {
            const denom = new decimal_1.Decimal(d.denomination);
            const sub = denom.times(d.quantity);
            declaredCash = declaredCash.plus(sub);
            return {
                denomination: denom.toFixed(2),
                quantity: d.quantity,
                subtotal: sub.toFixed(4),
            };
        });
        const declaredCards = new decimal_1.Decimal(input.declaredCards);
        const declaredTransfers = new decimal_1.Decimal(input.declaredTransfers);
        const declaredChecks = new decimal_1.Decimal(input.declaredChecks);
        const tolerance = new decimal_1.Decimal(input.toleranceAmount ?? CashShiftUseCase_1.DEFAULT_DISCREPANCY_TOLERANCE);
        return this.uow.runInTransaction(async (tx) => {
            const expected = await this.computeTheoreticalTotals(shift.id);
            const cashDiff = declaredCash.minus(expected.expectedCash);
            const cardsDiff = declaredCards.minus(expected.expectedCards);
            const transfersDiff = declaredTransfers.minus(expected.expectedTransfers);
            const checksDiff = declaredChecks.minus(expected.expectedChecks);
            const closedAt = new Date();
            const sealed = await tx.cashShift.updateMany({
                where: { id: shift.id, status: client_1.CashShiftStatus.ABIERTO },
                data: {
                    status: client_1.CashShiftStatus.CERRADO,
                    declaredCash: declaredCash.toFixed(4),
                    declaredCards: declaredCards.toFixed(4),
                    declaredTransfers: declaredTransfers.toFixed(4),
                    declaredChecks: declaredChecks.toFixed(4),
                    expectedCash: expected.expectedCash.toFixed(4),
                    expectedCards: expected.expectedCards.toFixed(4),
                    expectedTransfers: expected.expectedTransfers.toFixed(4),
                    expectedChecks: expected.expectedChecks.toFixed(4),
                    cashDifference: cashDiff.toFixed(4),
                    closedAt,
                },
            });
            if (sealed.count === 0) {
                return (0, result_1.err)((0, domain_error_1.domainError)('CASH_SHIFT_ALREADY_CLOSED', 'El turno ya fue cerrado simultáneamente.', 409));
            }
            if (preparedDenoms.length > 0) {
                await tx.cashCountDenomination.createMany({
                    data: preparedDenoms.map((d) => ({
                        cashShiftId: shift.id,
                        denomination: d.denomination,
                        quantity: d.quantity,
                        subtotal: d.subtotal,
                    })),
                });
            }
            const totalAbsDiff = cashDiff
                .abs()
                .plus(cardsDiff.abs())
                .plus(transfersDiff.abs())
                .plus(checksDiff.abs());
            let discrepancyAlertTriggered = false;
            if (totalAbsDiff.gt(tolerance)) {
                discrepancyAlertTriggered = true;
                await tx.fraudAlert.create({
                    data: {
                        ruleCode: cashDiff.isNegative()
                            ? 'CASH_SHIFT_SHORTAGE'
                            : 'CASH_SHIFT_DISCREPANCY',
                        severity: cashDiff.abs().gt(tolerance.times(5))
                            ? client_1.FraudSeverity.CRITICA
                            : client_1.FraudSeverity.ALTA,
                        branchId: shift.branchId,
                        userId: shift.cashierId,
                        description: `Descuadre en arqueo ciego terminal ${shift.terminal.code}. Diferencia efectivo: ${cashDiff.toFixed(2)}, tarjetas: ${cardsDiff.toFixed(2)}, transferencias: ${transfersDiff.toFixed(2)}.`,
                        payload: {
                            cashShiftId: shift.id,
                            terminalCode: shift.terminal.code,
                            cashDifference: cashDiff.toFixed(4),
                            cardsDifference: cardsDiff.toFixed(4),
                            transfersDifference: transfersDiff.toFixed(4),
                            checksDifference: checksDiff.toFixed(4),
                        },
                    },
                });
            }
            await this.auditLogger.log({
                userId: actor.userId,
                branchId: shift.branchId,
                terminalId: shift.terminalId,
                ipAddress,
                module: 'TREASURY',
                action: 'CASH_SHIFT_CLOSED_BLIND',
                entityName: 'CashShift',
                entityId: shift.id,
                afterData: {
                    declaredCash: declaredCash.toFixed(4),
                    expectedCash: expected.expectedCash.toFixed(4),
                    cashDifference: cashDiff.toFixed(4),
                    discrepancyAlertTriggered,
                },
            }, tx);
            return (0, result_1.ok)({
                cashShiftId: shift.id,
                terminalCode: shift.terminal.code,
                status: client_1.CashShiftStatus.CERRADO,
                closedAt: closedAt.toISOString(),
                declared: {
                    cash: declaredCash.toFixed(4),
                    cards: declaredCards.toFixed(4),
                    transfers: declaredTransfers.toFixed(4),
                    checks: declaredChecks.toFixed(4),
                },
                expectedCash: expected.expectedCash.toFixed(4),
                expectedCards: expected.expectedCards.toFixed(4),
                expectedTransfers: expected.expectedTransfers.toFixed(4),
                expectedChecks: expected.expectedChecks.toFixed(4),
                cashDifference: cashDiff.toFixed(4),
                discrepancyAlertTriggered,
            });
        });
    }
    async confirmBankTransfer(actor, paymentId, ipAddress) {
        const payment = await this.prisma.invoicePayment.findUnique({
            where: { id: paymentId },
        });
        if (!payment || payment.method !== client_1.PaymentMethod.TRANSFERENCIA) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Pago por transferencia no encontrado.', 404));
        }
        const updated = await this.prisma.invoicePayment.update({
            where: { id: payment.id },
            data: { treasuryConfirmed: true },
        });
        await this.auditLogger.log({
            userId: actor.userId,
            branchId: actor.branchId,
            ipAddress,
            module: 'TREASURY',
            action: 'BANK_TRANSFER_CONFIRMED',
            entityName: 'InvoicePayment',
            entityId: payment.id,
            afterData: {
                referenceNumber: payment.referenceNumber,
                amount: payment.amount.toString(),
                treasuryConfirmed: true,
            },
        });
        return (0, result_1.ok)(updated);
    }
    async listShifts(params) {
        return this.prisma.cashShift.findMany({
            where: {
                ...(params.branchId ? { branchId: params.branchId } : {}),
                ...(params.terminalId ? { terminalId: params.terminalId } : {}),
                ...(params.status ? { status: params.status } : {}),
            },
            include: {
                terminal: { select: { code: true, name: true } },
                cashier: { select: { username: true, fullName: true } },
                drops: true,
            },
            orderBy: { openedAt: 'desc' },
            take: 50,
        });
    }
    async computeTheoreticalTotals(cashShiftId) {
        const [shift, invoicePayments, receipts, drops, cashRefunds] = await Promise.all([
            this.prisma.cashShift.findUniqueOrThrow({ where: { id: cashShiftId } }),
            this.prisma.invoicePayment.findMany({
                where: {
                    invoice: {
                        cashShiftId,
                        status: { not: client_1.InvoiceStatus.ANULADA_PRE_TRANSMISION },
                    },
                },
            }),
            this.prisma.customerReceipt.findMany({
                where: { cashShiftId },
            }),
            this.prisma.cashDrop.findMany({
                where: { cashShiftId },
            }),
            this.prisma.creditNote.findMany({
                where: {
                    refundDestination: 'EFECTIVO',
                    invoice: { cashShiftId },
                },
            }),
        ]);
        let expectedCash = new decimal_1.Decimal(shift.openingFloat.toString());
        let expectedCards = new decimal_1.Decimal(0);
        let expectedTransfers = new decimal_1.Decimal(0);
        let expectedChecks = new decimal_1.Decimal(0);
        const accumulate = (method, rawAmount) => {
            const val = new decimal_1.Decimal(rawAmount);
            if (method === client_1.PaymentMethod.EFECTIVO) {
                expectedCash = expectedCash.plus(val);
            }
            else if (method === client_1.PaymentMethod.TARJETA_DEBITO ||
                method === client_1.PaymentMethod.TARJETA_CREDITO) {
                expectedCards = expectedCards.plus(val);
            }
            else if (method === client_1.PaymentMethod.TRANSFERENCIA) {
                expectedTransfers = expectedTransfers.plus(val);
            }
            else if (method === client_1.PaymentMethod.CHEQUE) {
                expectedChecks = expectedChecks.plus(val);
            }
        };
        for (const p of invoicePayments) {
            accumulate(p.method, p.amount.toString());
        }
        for (const r of receipts) {
            accumulate(r.paymentMethod, r.amount.toString());
        }
        for (const d of drops) {
            expectedCash = expectedCash.minus(new decimal_1.Decimal(d.amount.toString()));
        }
        for (const cn of cashRefunds) {
            expectedCash = expectedCash.minus(new decimal_1.Decimal(cn.totalAmount.toString()));
        }
        return { expectedCash, expectedCards, expectedTransfers, expectedChecks };
    }
};
exports.CashShiftUseCase = CashShiftUseCase;
exports.CashShiftUseCase = CashShiftUseCase = CashShiftUseCase_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(1, (0, common_1.Inject)(ports_1.UNIT_OF_WORK_PORT)),
    __param(2, (0, common_1.Inject)(ports_1.AUDIT_LOGGER_PORT)),
    __param(3, (0, common_1.Inject)(security_ports_1.SECURITY_REPO_PORT)),
    __param(4, (0, common_1.Inject)(security_ports_1.PASSWORD_HASHER_PORT)),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService, Object, Object, Object, Object])
], CashShiftUseCase);
//# sourceMappingURL=cash-shift.use-case.js.map