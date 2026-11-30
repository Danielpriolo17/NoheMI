import { Inject, Injectable } from '@nestjs/common';
import {
  CycleCountStatus,
  DispatchStatus,
  FraudSeverity,
} from '@prisma/client';
import {
  AUDIT_LOGGER_PORT,
  AuditLoggerPort,
  UNIT_OF_WORK_PORT,
  UnitOfWorkPort,
} from '../../../shared/application/ports';
import { Decimal } from '../../../shared/domain/decimal';
import { DomainError, domainError } from '../../../shared/domain/domain-error';
import { err, ok, Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { AuthenticatedUser } from '../../security/domain/auth.types';

const ALLOWED_DISPATCH_TRANSITIONS: Record<DispatchStatus, DispatchStatus[]> = {
  PENDIENTE_ALISTAMIENTO: [DispatchStatus.EN_ALISTAMIENTO, DispatchStatus.RECHAZADO],
  EN_ALISTAMIENTO: [DispatchStatus.CARGADO, DispatchStatus.RECHAZADO],
  CARGADO: [DispatchStatus.EN_RUTA, DispatchStatus.ENTREGADO],
  EN_RUTA: [
    DispatchStatus.ENTREGADO,
    DispatchStatus.ENTREGA_PARCIAL,
    DispatchStatus.RECHAZADO,
  ],
  ENTREGADO: [],
  ENTREGA_PARCIAL: [DispatchStatus.EN_RUTA, DispatchStatus.ENTREGADO],
  RECHAZADO: [DispatchStatus.PENDIENTE_ALISTAMIENTO],
};

@Injectable()
export class DispatchGateUseCase {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(UNIT_OF_WORK_PORT)
    private readonly uow: UnitOfWorkPort,
    @Inject(AUDIT_LOGGER_PORT)
    private readonly auditLogger: AuditLoggerPort,
  ) {}

  /**
   * Agrupa pedidos pendientes por zona y valida capacidad del camión en toneladas y m³ (RF-16).
   */
  async assignRouteAndVehicle(
    actor: AuthenticatedUser,
    input: {
      dispatchOrderIds: string[];
      vehiclePlate: string;
      driverName: string;
      maxTruckCapacityTons: number;
      maxTruckVolumeM3: number;
    },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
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
      return err(
        domainError('NOT_FOUND', 'Una o más órdenes de despacho no existen.', 404),
      );
    }

    let totalWeightKg = new Decimal(0);
    let totalVolumeM3 = new Decimal(0);

    for (const o of orders) {
      if (
        o.status !== DispatchStatus.PENDIENTE_ALISTAMIENTO &&
        o.status !== DispatchStatus.EN_ALISTAMIENTO &&
        o.status !== DispatchStatus.CARGADO
      ) {
        return err(
          domainError(
            'CONFLICT',
            `La orden ${o.orderNumber} ya está en estado ${o.status}.`,
            409,
          ),
        );
      }
      totalWeightKg = totalWeightKg.plus(new Decimal(o.totalWeightKg.toString()));
      totalVolumeM3 = totalVolumeM3.plus(new Decimal(o.totalVolumeM3.toString()));
    }

    const totalTons = totalWeightKg.dividedBy(1000);
    if (totalTons.gt(input.maxTruckCapacityTons)) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          `Sobrecarga de peso: el manifiesto suma ${totalTons.toFixed(3)} ton y el camión soporta ${input.maxTruckCapacityTons} ton.`,
          422,
        ),
      );
    }

    if (totalVolumeM3.gt(input.maxTruckVolumeM3)) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          `Sobrecarga de volumen: el manifiesto suma ${totalVolumeM3.toFixed(3)} m³ y el camión soporta ${input.maxTruckVolumeM3} m³.`,
          422,
        ),
      );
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

    return ok({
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

  /**
   * Avanza el estado del ciclo de despacho con evidencia móvil (RF-16).
   */
  async updateDispatchStatus(
    actor: AuthenticatedUser,
    dispatchOrderId: string,
    input: {
      nextStatus: DispatchStatus;
      proofPhotoUrl?: string;
    },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const order = await this.prisma.dispatchOrder.findUnique({
      where: { id: dispatchOrderId },
    });

    if (!order) {
      return err(domainError('NOT_FOUND', 'Orden de despacho no encontrada.', 404));
    }

    const allowed = ALLOWED_DISPATCH_TRANSITIONS[order.status];
    if (!allowed.includes(input.nextStatus)) {
      return err(
        domainError(
          'CONFLICT',
          `Transición inválida de ${order.status} a ${input.nextStatus}.`,
          409,
        ),
      );
    }

    // No puede pasar a EN_RUTA sin haber sido validada en portería (CB-07)
    if (input.nextStatus === DispatchStatus.EN_RUTA && !order.gatePassBurnedAt) {
      return err(
        domainError(
          'FORBIDDEN',
          'La orden debe ser escaneada y validada obligatoriamente en portería antes de marcarse EN_RUTA (RF-16 / CB-07).',
          403,
        ),
      );
    }

    const updated = await this.prisma.dispatchOrder.update({
      where: { id: order.id },
      data: {
        status: input.nextStatus,
        proofPhotoUrl: input.proofPhotoUrl?.trim() ?? order.proofPhotoUrl,
        deliveredAt:
          input.nextStatus === DispatchStatus.ENTREGADO ||
          input.nextStatus === DispatchStatus.ENTREGA_PARCIAL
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

    return ok(updated as unknown as Record<string, unknown>);
  }

  /**
   * Barrera Antifraude 3 (RF-16 / CB-07):
   * Escaneo único de QR en portería. Quema atómicamente el token; cualquier segundo escaneo
   * dispara alerta antifraude CRITICA e impide la salida duplicada.
   */
  async scanGatePass(
    actor: AuthenticatedUser,
    gatePassToken: string,
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const cleanToken = gatePassToken.trim();

    return this.uow.runInTransaction<Result<Record<string, unknown>, DomainError>>(
      async (tx) => {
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
          return err(
            domainError(
              'NOT_FOUND',
              `Código de portería '${cleanToken}' no reconocido.`,
              404,
            ),
          );
        }

        // Intento de reutilización de factura/orden vieja en portería (CB-07)
        if (order.gatePassBurnedAt) {
          await tx.fraudAlert.create({
            data: {
              ruleCode: 'DUPLICATE_GATE_PASS_SCAN',
              severity: FraudSeverity.CRITICA,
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

          await this.auditLogger.log(
            {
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
            },
            tx,
          );

          return err(
            domainError(
              'GATE_PASS_ALREADY_USED',
              `SALIDA BLOQUEADA (CB-07): esta orden ya salió por portería el ${order.gatePassBurnedAt.toISOString()}. Alerta enviada a Gerencia.`,
              409,
              {
                firstBurnedAt: order.gatePassBurnedAt.toISOString(),
                invoiceNumber: order.invoice.fullNumber,
              },
            ),
          );
        }

        const burnedAt = new Date();
        const nextStatus =
          order.zone === 'MOSTRADOR'
            ? DispatchStatus.ENTREGADO
            : DispatchStatus.EN_RUTA;

        // Update condicional atómico (WHERE gatePassBurnedAt IS NULL) para concurrencia en doble escáner
        const updatedCount = await tx.dispatchOrder.updateMany({
          where: { id: order.id, gatePassBurnedAt: null },
          data: {
            gatePassBurnedAt: burnedAt,
            gateCheckedBy: actor.userId,
            status: nextStatus,
            ...(nextStatus === DispatchStatus.ENTREGADO
              ? { deliveredAt: burnedAt }
              : {}),
          },
        });

        if (updatedCount.count === 0) {
          return err(
            domainError(
              'GATE_PASS_ALREADY_USED',
              'El código de portería acaba de ser escaneado simultáneamente.',
              409,
            ),
          );
        }

        await this.auditLogger.log(
          {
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
          },
          tx,
        );

        return ok({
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
      },
    );
  }

  /**
   * Protocolo de Stock Fantasma (CB-02):
   * Reportado por bodega/despachador cuando el sistema indica stock pero físicamente hay 0.
   * (1) Bloquea temporalmente el SKU para nuevas ventas;
   * (2) Dispara orden automática de conteo cíclico urgente;
   * (3) Retorna sustitutos equivalentes disponibles para caja.
   */
  async reportPhantomStock(
    actor: AuthenticatedUser,
    input: {
      dispatchOrderId?: string;
      productId: string;
      warehouseId: string;
      notes: string;
    },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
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
      return err(domainError('NOT_FOUND', 'Saldo de SKU en bodega no encontrado.', 404));
    }

    const countNumber = `CNT-CB02-${Date.now()}`;

    const urgentCount = await this.uow.runInTransaction(async (tx) => {
      // 1. Bloquear SKU para nuevas ventas en esa bodega
      await tx.inventoryBalance.update({
        where: { id: balance.id },
        data: { salesBlocked: true },
      });

      // 2. Disparar conteo cíclico urgente congelando el saldo teórico actual
      const cc = await tx.cycleCount.create({
        data: {
          countNumber,
          warehouseId: input.warehouseId,
          scope: `URGENTE_CB02_${balance.product.sku}`,
          status: CycleCountStatus.ABIERTO,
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
          severity: FraudSeverity.ALTA,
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

      await this.auditLogger.log(
        {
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
        },
        tx,
      );

      return cc;
    });

    // 3. Opciones de sustitutos disponibles para atención inmediata en caja
    const availableSubstitutes = balance.product.substitutes
      .filter((s) => s.target.inventoryBalances.length > 0)
      .map((s) => ({
        productId: s.target.id,
        sku: s.target.sku,
        name: s.target.name,
        baseSalePrice: s.target.baseSalePrice.toString(),
        availableQty: s.target.inventoryBalances[0].availableQty.toString(),
      }));

    return ok({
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

  async listDispatchOrders(params: { status?: DispatchStatus; zone?: string }) {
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
}