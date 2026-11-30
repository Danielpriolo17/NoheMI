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
exports.DispatchGateUseCase = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const ports_1 = require("../../../shared/application/ports");
const decimal_1 = require("../../../shared/domain/decimal");
const domain_error_1 = require("../../../shared/domain/domain-error");
const result_1 = require("../../../shared/domain/result");
const prisma_service_1 = require("../../../shared/infra/prisma.service");
const ALLOWED_DISPATCH_TRANSITIONS = {
    PENDIENTE_ALISTAMIENTO: [client_1.DispatchStatus.EN_ALISTAMIENTO, client_1.DispatchStatus.RECHAZADO],
    EN_ALISTAMIENTO: [client_1.DispatchStatus.CARGADO, client_1.DispatchStatus.RECHAZADO],
    CARGADO: [client_1.DispatchStatus.EN_RUTA, client_1.DispatchStatus.ENTREGADO],
    EN_RUTA: [
        client_1.DispatchStatus.ENTREGADO,
        client_1.DispatchStatus.ENTREGA_PARCIAL,
        client_1.DispatchStatus.RECHAZADO,
    ],
    ENTREGADO: [],
    ENTREGA_PARCIAL: [client_1.DispatchStatus.EN_RUTA, client_1.DispatchStatus.ENTREGADO],
    RECHAZADO: [client_1.DispatchStatus.PENDIENTE_ALISTAMIENTO],
};
let DispatchGateUseCase = class DispatchGateUseCase {
    prisma;
    uow;
    auditLogger;
    constructor(prisma, uow, auditLogger) {
        this.prisma = prisma;
        this.uow = uow;
        this.auditLogger = auditLogger;
    }
    async assignRouteAndVehicle(actor, input, ipAddress) {
        const orders = await this.prisma.dispatchOrder.findMany({
            where: { id: { in: input.dispatchOrderIds } },
            include: {
                invoice: {
                    select: {
                        fullNumber: true,
                        customer: { select: { fullName: true } },
                    },
                },
            },
        });
        if (orders.length !== new Set(input.dispatchOrderIds).size) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Una o más órdenes de despacho no existen.', 404));
        }
        let totalWeightKg = new decimal_1.Decimal(0);
        let totalVolumeM3 = new decimal_1.Decimal(0);
        for (const o of orders) {
            if (o.status !== client_1.DispatchStatus.PENDIENTE_ALISTAMIENTO &&
                o.status !== client_1.DispatchStatus.EN_ALISTAMIENTO &&
                o.status !== client_1.DispatchStatus.CARGADO) {
                return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', `La orden ${o.orderNumber} ya está en estado ${o.status}.`, 409));
            }
            totalWeightKg = totalWeightKg.plus(new decimal_1.Decimal(o.totalWeightKg.toString()));
            totalVolumeM3 = totalVolumeM3.plus(new decimal_1.Decimal(o.totalVolumeM3.toString()));
        }
        const totalTons = totalWeightKg.dividedBy(1000);
        if (totalTons.gt(input.maxTruckCapacityTons)) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `Sobrecarga de peso: el manifiesto suma ${totalTons.toFixed(3)} ton y el camión soporta ${input.maxTruckCapacityTons} ton.`, 422));
        }
        if (totalVolumeM3.gt(input.maxTruckVolumeM3)) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', `Sobrecarga de volumen: el manifiesto suma ${totalVolumeM3.toFixed(3)} m³ y el camión soporta ${input.maxTruckVolumeM3} m³.`, 422));
        }
        const plate = input.vehiclePlate.trim().toUpperCase();
        const driver = input.driverName.trim();
        await this.prisma.dispatchOrder.updateMany({
            where: { id: { in: input.dispatchOrderIds } },
            data: {
                vehiclePlate: plate,
                driverName: driver,
            },
        });
        await this.auditLogger.log({
            userId: actor.userId,
            branchId: actor.branchId,
            ipAddress,
            module: 'LOGISTICS',
            action: 'ROUTE_MANIFEST_ASSIGNED',
            entityName: 'DispatchOrder',
            entityId: plate,
            afterData: {
                vehiclePlate: plate,
                driverName: driver,
                orderCount: orders.length,
                totalTons: totalTons.toFixed(3),
                totalVolumeM3: totalVolumeM3.toFixed(4),
            },
        });
        return (0, result_1.ok)({
            vehiclePlate: plate,
            driverName: driver,
            totalWeightKg: totalWeightKg.toFixed(2),
            totalTons: totalTons.toFixed(3),
            totalVolumeM3: totalVolumeM3.toFixed(4),
            manifestOrders: orders.map((o) => ({
                id: o.id,
                orderNumber: o.orderNumber,
                invoiceNumber: o.invoice.fullNumber,
                customerName: o.invoice.customer.fullName,
                zone: o.zone,
                deliveryAddress: o.deliveryAddress,
                gatePassToken: o.gatePassToken,
            })),
        });
    }
    async updateDispatchStatus(actor, dispatchOrderId, input, ipAddress) {
        const order = await this.prisma.dispatchOrder.findUnique({
            where: { id: dispatchOrderId },
        });
        if (!order) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Orden de despacho no encontrada.', 404));
        }
        const allowed = ALLOWED_DISPATCH_TRANSITIONS[order.status];
        if (!allowed.includes(input.nextStatus)) {
            return (0, result_1.err)((0, domain_error_1.domainError)('CONFLICT', `Transición inválida de ${order.status} a ${input.nextStatus}.`, 409));
        }
        if (input.nextStatus === client_1.DispatchStatus.EN_RUTA && !order.gatePassBurnedAt) {
            return (0, result_1.err)((0, domain_error_1.domainError)('FORBIDDEN', 'La orden debe ser escaneada y validada obligatoriamente en portería antes de marcarse EN_RUTA (RF-16 / CB-07).', 403));
        }
        const updated = await this.prisma.dispatchOrder.update({
            where: { id: order.id },
            data: {
                status: input.nextStatus,
                proofPhotoUrl: input.proofPhotoUrl?.trim() ?? order.proofPhotoUrl,
                deliveredAt: input.nextStatus === client_1.DispatchStatus.ENTREGADO ||
                    input.nextStatus === client_1.DispatchStatus.ENTREGA_PARCIAL
                    ? new Date()
                    : order.deliveredAt,
            },
        });
        await this.auditLogger.log({
            userId: actor.userId,
            branchId: actor.branchId,
            ipAddress,
            module: 'LOGISTICS',
            action: 'DISPATCH_STATUS_UPDATED',
            entityName: 'DispatchOrder',
            entityId: order.id,
            beforeData: { status: order.status },
            afterData: {
                status: updated.status,
                proofPhotoUrl: updated.proofPhotoUrl,
            },
        });
        return (0, result_1.ok)(updated);
    }
    async scanGatePass(actor, gatePassToken, ipAddress) {
        const cleanToken = gatePassToken.trim();
        return this.uow.runInTransaction(async (tx) => {
            const order = await tx.dispatchOrder.findUnique({
                where: { gatePassToken: cleanToken },
                include: {
                    invoice: {
                        include: {
                            customer: { select: { taxId: true, fullName: true } },
                            items: {
                                include: {
                                    product: { select: { sku: true, name: true } },
                                },
                            },
                        },
                    },
                },
            });
            if (!order) {
                return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', `Código de portería '${cleanToken}' no reconocido.`, 404));
            }
            if (order.gatePassBurnedAt) {
                await tx.fraudAlert.create({
                    data: {
                        ruleCode: 'DUPLICATE_GATE_PASS_SCAN',
                        severity: client_1.FraudSeverity.CRITICA,
                        branchId: actor.branchId,
                        userId: actor.userId,
                        description: `ALERTA CRÍTICA CB-07: Intento de salida duplicada en portería con QR ya utilizado (${cleanToken}, factura ${order.invoice.fullNumber}).`,
                        payload: {
                            dispatchOrderId: order.id,
                            orderNumber: order.orderNumber,
                            invoiceNumber: order.invoice.fullNumber,
                            firstBurnedAt: order.gatePassBurnedAt.toISOString(),
                            attemptedBy: actor.username,
                        },
                    },
                });
                await this.auditLogger.log({
                    userId: actor.userId,
                    branchId: actor.branchId,
                    ipAddress,
                    module: 'LOGISTICS_GATE',
                    action: 'GATE_PASS_DUPLICATE_ATTEMPT_BLOCKED',
                    entityName: 'DispatchOrder',
                    entityId: order.id,
                    metadata: {
                        gatePassToken: cleanToken,
                        firstBurnedAt: order.gatePassBurnedAt.toISOString(),
                    },
                }, tx);
                return (0, result_1.err)((0, domain_error_1.domainError)('GATE_PASS_ALREADY_USED', `SALIDA BLOQUEADA (CB-07): esta orden ya salió por portería el ${order.gatePassBurnedAt.toISOString()}. Alerta enviada a Gerencia.`, 409, {
                    firstBurnedAt: order.gatePassBurnedAt.toISOString(),
                    invoiceNumber: order.invoice.fullNumber,
                }));
            }
            const burnedAt = new Date();
            const nextStatus = order.zone === 'MOSTRADOR'
                ? client_1.DispatchStatus.ENTREGADO
                : client_1.DispatchStatus.EN_RUTA;
            const updatedCount = await tx.dispatchOrder.updateMany({
                where: { id: order.id, gatePassBurnedAt: null },
                data: {
                    gatePassBurnedAt: burnedAt,
                    gateCheckedBy: actor.userId,
                    status: nextStatus,
                    ...(nextStatus === client_1.DispatchStatus.ENTREGADO
                        ? { deliveredAt: burnedAt }
                        : {}),
                },
            });
            if (updatedCount.count === 0) {
                return (0, result_1.err)((0, domain_error_1.domainError)('GATE_PASS_ALREADY_USED', 'El código de portería acaba de ser escaneado simultáneamente.', 409));
            }
            await this.auditLogger.log({
                userId: actor.userId,
                branchId: actor.branchId,
                ipAddress,
                module: 'LOGISTICS_GATE',
                action: 'GATE_PASS_BURNED_EXIT_AUTHORIZED',
                entityName: 'DispatchOrder',
                entityId: order.id,
                afterData: {
                    gatePassToken: cleanToken,
                    invoiceNumber: order.invoice.fullNumber,
                    nextStatus,
                },
            }, tx);
            return (0, result_1.ok)({
                authorized: true,
                burnedAt: burnedAt.toISOString(),
                orderNumber: order.orderNumber,
                invoiceNumber: order.invoice.fullNumber,
                status: nextStatus,
                customer: order.invoice.customer,
                vehiclePlate: order.vehiclePlate,
                driverName: order.driverName,
                itemsToVerifyPhysically: order.invoice.items.map((item) => ({
                    sku: item.product.sku,
                    name: item.product.name,
                    uomCode: item.uomCode,
                    soldQty: item.soldQty.toString(),
                })),
            });
        });
    }
    async reportPhantomStock(actor, input, ipAddress) {
        const balance = await this.prisma.inventoryBalance.findUnique({
            where: {
                productId_warehouseId: {
                    productId: input.productId,
                    warehouseId: input.warehouseId,
                },
            },
            include: {
                product: {
                    include: {
                        substitutes: {
                            where: { relationType: 'SUBSTITUTE' },
                            include: {
                                target: {
                                    select: {
                                        id: true,
                                        sku: true,
                                        name: true,
                                        baseSalePrice: true,
                                        inventoryBalances: {
                                            where: {
                                                warehouseId: input.warehouseId,
                                                availableQty: { gt: 0 },
                                                salesBlocked: false,
                                            },
                                        },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        });
        if (!balance) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', 'Saldo de SKU en bodega no encontrado.', 404));
        }
        const countNumber = `CNT-CB02-${Date.now()}`;
        const urgentCount = await this.uow.runInTransaction(async (tx) => {
            await tx.inventoryBalance.update({
                where: { id: balance.id },
                data: { salesBlocked: true },
            });
            const cc = await tx.cycleCount.create({
                data: {
                    countNumber,
                    warehouseId: input.warehouseId,
                    scope: `URGENTE_CB02_${balance.product.sku}`,
                    status: client_1.CycleCountStatus.ABIERTO,
                    createdBy: actor.userId,
                    items: {
                        create: [
                            {
                                productId: input.productId,
                                frozenSystemQty: balance.physicalQty.toString(),
                            },
                        ],
                    },
                },
            });
            await tx.fraudAlert.create({
                data: {
                    ruleCode: 'PHANTOM_STOCK_CB02',
                    severity: client_1.FraudSeverity.ALTA,
                    branchId: actor.branchId,
                    userId: actor.userId,
                    description: `Stock fantasma reportado en SKU ${balance.product.sku}. SKU bloqueado y conteo urgente ${countNumber} creado. Nota: ${input.notes}`,
                    payload: {
                        productId: input.productId,
                        warehouseId: input.warehouseId,
                        dispatchOrderId: input.dispatchOrderId ?? null,
                        urgentCycleCountId: cc.id,
                    },
                },
            });
            await this.auditLogger.log({
                userId: actor.userId,
                branchId: actor.branchId,
                ipAddress,
                module: 'LOGISTICS',
                action: 'PHANTOM_STOCK_REPORTED_CB02',
                entityName: 'InventoryBalance',
                entityId: balance.id,
                afterData: {
                    salesBlocked: true,
                    urgentCycleCountId: cc.id,
                    countNumber,
                },
            }, tx);
            return cc;
        });
        const availableSubstitutes = balance.product.substitutes
            .filter((s) => s.target.inventoryBalances.length > 0)
            .map((s) => ({
            productId: s.target.id,
            sku: s.target.sku,
            name: s.target.name,
            baseSalePrice: s.target.baseSalePrice.toString(),
            availableQty: s.target.inventoryBalances[0].availableQty.toString(),
        }));
        return (0, result_1.ok)({
            skuBlocked: balance.product.sku,
            salesBlocked: true,
            urgentCycleCount: {
                id: urgentCount.id,
                countNumber: urgentCount.countNumber,
            },
            availableSubstitutes,
            recommendedCashierActions: [
                'Ofrecer producto sustituto equivalente al cliente',
                'Convertir ítem a entrega pendiente / pedido a proveedor',
                'Emitir Nota Crédito inmediata sin fricción',
            ],
        });
    }
    async listDispatchOrders(params) {
        return this.prisma.dispatchOrder.findMany({
            where: {
                ...(params.status ? { status: params.status } : {}),
                ...(params.zone ? { zone: params.zone.trim().toUpperCase() } : {}),
            },
            include: {
                invoice: {
                    select: {
                        fullNumber: true,
                        grandTotal: true,
                        customer: { select: { taxId: true, fullName: true, phone: true } },
                    },
                },
            },
            orderBy: { createdAt: 'desc' },
            take: 100,
        });
    }
};
exports.DispatchGateUseCase = DispatchGateUseCase;
exports.DispatchGateUseCase = DispatchGateUseCase = __decorate([
    (0, common_1.Injectable)(),
    __param(1, (0, common_1.Inject)(ports_1.UNIT_OF_WORK_PORT)),
    __param(2, (0, common_1.Inject)(ports_1.AUDIT_LOGGER_PORT)),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService, Object, Object])
], DispatchGateUseCase);
//# sourceMappingURL=dispatch-gate.use-case.js.map