import { Inject, Injectable } from '@nestjs/common';
import {
  CashShiftStatus,
  FraudSeverity,
  InvoiceStatus,
  PaymentMethod,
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
import {
  PASSWORD_HASHER_PORT,
  PasswordHasherPort,
  SECURITY_REPO_PORT,
  SecurityRepositoryPort,
} from '../../security/domain/security.ports';

export interface DenominationCountInput {
  denomination: number;
  quantity: number;
}

export interface BlindCloseShiftInput {
  cashShiftId: string;
  denominations: DenominationCountInput[];
  declaredCards: number;
  declaredTransfers: number;
  declaredChecks: number;
  toleranceAmount?: number; // Tolerancia parametrizable para alerta de descuadre
}

@Injectable()
export class CashShiftUseCase {
  private static readonly DEFAULT_DISCREPANCY_TOLERANCE = 5000;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(UNIT_OF_WORK_PORT)
    private readonly uow: UnitOfWorkPort,
    @Inject(AUDIT_LOGGER_PORT)
    private readonly auditLogger: AuditLoggerPort,
    @Inject(SECURITY_REPO_PORT)
    private readonly securityRepo: SecurityRepositoryPort,
    @Inject(PASSWORD_HASHER_PORT)
    private readonly hasher: PasswordHasherPort,
  ) {}

  /**
   * RF-18: Apertura de turno de caja con base inicial.
   * Bloquea apertura si la terminal o el cajero ya tienen un turno ABIERTO.
   */
  async openShift(
    actor: AuthenticatedUser,
    input: { terminalId: string; openingFloat: number },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const openingFloat = new Decimal(input.openingFloat);
    if (openingFloat.isNegative()) {
      return err(
        domainError('VALIDATION_ERROR', 'La base inicial de caja no puede ser negativa.', 400),
      );
    }

    const [terminal, activeOnTerminal, activeForCashier] = await Promise.all([
      this.prisma.posTerminal.findUnique({ where: { id: input.terminalId } }),
      this.prisma.cashShift.findFirst({
        where: { terminalId: input.terminalId, status: CashShiftStatus.ABIERTO },
      }),
      this.prisma.cashShift.findFirst({
        where: { cashierId: actor.userId, status: CashShiftStatus.ABIERTO },
      }),
    ]);

    if (!terminal || !terminal.isActive) {
      return err(domainError('NOT_FOUND', 'Terminal POS no encontrada o inactiva.', 404));
    }
    if (activeOnTerminal) {
      return err(
        domainError(
          'CONFLICT',
          `La terminal ${terminal.code} ya tiene un turno abierto (${activeOnTerminal.id}).`,
          409,
        ),
      );
    }
    if (activeForCashier) {
      return err(
        domainError(
          'CONFLICT',
          `El cajero ${actor.username} ya tiene un turno activo en otra terminal (${activeForCashier.id}).`,
          409,
        ),
      );
    }

    const shift = await this.prisma.cashShift.create({
      data: {
        branchId: terminal.branchId,
        terminalId: terminal.id,
        cashierId: actor.userId,
        status: CashShiftStatus.ABIERTO,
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

    return ok({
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

  /**
   * Monitorea estado del turno y alerta obligatoria de sangría por tope de seguridad (RF-19)
   * SIN revelar el saldo teórico de caja a roles restringidos (*).
   */
  async getShiftSafetyStatus(
    actor: AuthenticatedUser,
    cashShiftId: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const shift = await this.prisma.cashShift.findUnique({
      where: { id: cashShiftId },
      include: {
        terminal: { select: { code: true, name: true, maxCashAllowed: true } },
        drops: true,
      },
    });

    if (!shift) {
      return err(domainError('NOT_FOUND', 'Turno de caja no encontrado.', 404));
    }

    if (!actor.canViewCashExpected && shift.cashierId !== actor.userId) {
      return err(
        domainError('FORBIDDEN', 'Solo puede consultar su propio turno de caja.', 403),
      );
    }

    const expected = await this.computeTheoreticalTotals(shift.id);
    const maxCash = new Decimal(shift.terminal.maxCashAllowed.toString());
    const cashDropAlertRequired =
      shift.status === CashShiftStatus.ABIERTO &&
      maxCash.gt(0) &&
      expected.expectedCash.gt(maxCash);

    const totalDrops = shift.drops.reduce(
      (acc, d) => acc.plus(new Decimal(d.amount.toString())),
      new Decimal(0),
    );

    return ok({
      cashShiftId: shift.id,
      terminalCode: shift.terminal.code,
      status: shift.status,
      openingFloat: shift.openingFloat.toString(),
      totalDrops: totalDrops.toFixed(4),
      dropsCount: shift.drops.length,
      maxCashAllowed: maxCash.toFixed(4),
      cashDropAlertRequired,
      // El interceptor SensitiveMaskingInterceptor elimina automáticamente expected* para cajeros (*)
      expectedCash: expected.expectedCash.toFixed(4),
      expectedCards: expected.expectedCards.toFixed(4),
      expectedTransfers: expected.expectedTransfers.toFixed(4),
      expectedChecks: expected.expectedChecks.toFixed(4),
    });
  }

  /**
   * RF-19: Retiro parcial de efectivo (Sangría) con doble confirmación digital
   * (cajero que entrega + tesorero/administrador que recibe mediante PIN Argon2id).
   */
  async registerCashDrop(
    actor: AuthenticatedUser,
    input: {
      cashShiftId: string;
      amount: number;
      destination: 'BOVEDA' | 'CONSIGNACION' | 'CAJA_MENOR';
      receiverUsername: string;
      receiverPin: string;
    },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const amount = new Decimal(input.amount);
    if (amount.lte(0)) {
      return err(
        domainError('VALIDATION_ERROR', 'El monto de la sangría debe ser mayor a cero.', 400),
      );
    }

    const shift = await this.prisma.cashShift.findUnique({
      where: { id: input.cashShiftId },
      include: { terminal: true },
    });

    if (!shift) {
      return err(domainError('NOT_FOUND', 'Turno de caja no encontrado.', 404));
    }
    if (shift.status !== CashShiftStatus.ABIERTO) {
      return err(
        domainError(
          'CASH_SHIFT_ALREADY_CLOSED',
          'No se pueden registrar sangrías sobre un turno ya cerrado.',
          409,
        ),
      );
    }

    // Doble confirmación digital: validar identidad y PIN del receptor (Tesorero / Admin)
    const receiver = await this.securityRepo.findByUsername(
      input.receiverUsername.trim(),
    );
    if (
      !receiver ||
      !receiver.isActive ||
      !receiver.role.canApproveOverride ||
      !receiver.supervisorPinHash
    ) {
      return err(
        domainError(
          'INVALID_SUPERVISOR_PIN',
          'El receptor de la sangría debe ser un Tesorero o Administrador activo con PIN configurado.',
          403,
        ),
      );
    }

    if (receiver.id === actor.userId && receiver.role.code !== 'ADMIN_GERENCIA') {
      return err(
        domainError(
          'FORBIDDEN',
          'Segregación de funciones: el mismo cajero no puede confirmar la recepción de su propia sangría.',
          403,
        ),
      );
    }

    const pinValid = await this.hasher.verify(
      receiver.supervisorPinHash,
      input.receiverPin,
    );
    if (!pinValid) {
      return err(
        domainError('INVALID_SUPERVISOR_PIN', 'PIN del receptor de sangría incorrecto.', 401),
      );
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

    return ok({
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

  /**
   * RF-20 & CB-07 (Barrera 2): Cierre de caja con Arqueo Ciego obligatorio.
   * - Sella el turno de forma definitiva (inmutable).
   * - Calcula teórico por medio de pago al instante del cierre.
   * - Dispara alerta antifraude automática si el descuadre supera la tolerancia.
   */
  async closeShiftBlind(
    actor: AuthenticatedUser,
    input: BlindCloseShiftInput,
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const shift = await this.prisma.cashShift.findUnique({
      where: { id: input.cashShiftId },
      include: { terminal: true },
    });

    if (!shift) {
      return err(domainError('NOT_FOUND', 'Turno de caja no encontrado.', 404));
    }
    if (shift.status !== CashShiftStatus.ABIERTO) {
      return err(
        domainError(
          'CASH_SHIFT_ALREADY_CLOSED',
          'Este turno de caja ya fue cerrado y bloqueado.',
          409,
        ),
      );
    }
    if (!actor.canViewCashExpected && shift.cashierId !== actor.userId) {
      return err(
        domainError(
          'FORBIDDEN',
          'Un cajero solo puede ejecutar el arqueo de su propio turno.',
          403,
        ),
      );
    }

    // Calcular efectivo físico declarado por denominación
    let declaredCash = new Decimal(0);
    const preparedDenoms = input.denominations.map((d) => {
      const denom = new Decimal(d.denomination);
      const sub = denom.times(d.quantity);
      declaredCash = declaredCash.plus(sub);
      return {
        denomination: denom.toFixed(2),
        quantity: d.quantity,
        subtotal: sub.toFixed(4),
      };
    });

    const declaredCards = new Decimal(input.declaredCards);
    const declaredTransfers = new Decimal(input.declaredTransfers);
    const declaredChecks = new Decimal(input.declaredChecks);
    const tolerance = new Decimal(
      input.toleranceAmount ?? CashShiftUseCase.DEFAULT_DISCREPANCY_TOLERANCE,
    );

    return this.uow.runInTransaction<Result<Record<string, unknown>, DomainError>>(
      async (tx) => {
        const expected = await this.computeTheoreticalTotals(shift.id);

        const cashDiff = declaredCash.minus(expected.expectedCash);
        const cardsDiff = declaredCards.minus(expected.expectedCards);
        const transfersDiff = declaredTransfers.minus(expected.expectedTransfers);
        const checksDiff = declaredChecks.minus(expected.expectedChecks);
        const closedAt = new Date();

        // Sello atómico condicional para impedir cierres concurrentes
        const sealed = await tx.cashShift.updateMany({
          where: { id: shift.id, status: CashShiftStatus.ABIERTO },
          data: {
            status: CashShiftStatus.CERRADO,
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
          return err(
            domainError(
              'CASH_SHIFT_ALREADY_CLOSED',
              'El turno ya fue cerrado simultáneamente.',
              409,
            ),
          );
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
                ? FraudSeverity.CRITICA
                : FraudSeverity.ALTA,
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

        await this.auditLogger.log(
          {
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
          },
          tx,
        );

        return ok({
          cashShiftId: shift.id,
          terminalCode: shift.terminal.code,
          status: CashShiftStatus.CERRADO,
          closedAt: closedAt.toISOString(),
          declared: {
            cash: declaredCash.toFixed(4),
            cards: declaredCards.toFixed(4),
            transfers: declaredTransfers.toFixed(4),
            checks: declaredChecks.toFixed(4),
          },
          // Para el cajero (*), SensitiveMaskingInterceptor remueve automáticamente estos campos
          expectedCash: expected.expectedCash.toFixed(4),
          expectedCards: expected.expectedCards.toFixed(4),
          expectedTransfers: expected.expectedTransfers.toFixed(4),
          expectedChecks: expected.expectedChecks.toFixed(4),
          cashDifference: cashDiff.toFixed(4),
          discrepancyAlertTriggered,
        });
      },
    );
  }

  /**
   * RF-18: Confirmación en tesorería de pagos recibidos por transferencia bancaria.
   */
  async confirmBankTransfer(
    actor: AuthenticatedUser,
    paymentId: string,
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const payment = await this.prisma.invoicePayment.findUnique({
      where: { id: paymentId },
    });
    if (!payment || payment.method !== PaymentMethod.TRANSFERENCIA) {
      return err(
        domainError('NOT_FOUND', 'Pago por transferencia no encontrado.', 404),
      );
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

    return ok(updated as unknown as Record<string, unknown>);
  }

  async listShifts(params: {
    branchId?: string;
    terminalId?: string;
    status?: CashShiftStatus;
  }) {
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

  /**
   * Calcula el saldo teórico por medio de pago sumando:
   * Base inicial + Ventas POS válidas + Recaudos de cartera en el turno - Sangrías - Reembolsos efectivo.
   */
  private async computeTheoreticalTotals(cashShiftId: string): Promise<{
    expectedCash: Decimal;
    expectedCards: Decimal;
    expectedTransfers: Decimal;
    expectedChecks: Decimal;
  }> {
    const [shift, invoicePayments, receipts, drops, cashRefunds] =
      await Promise.all([
        this.prisma.cashShift.findUniqueOrThrow({ where: { id: cashShiftId } }),
        this.prisma.invoicePayment.findMany({
          where: {
            invoice: {
              cashShiftId,
              status: { not: InvoiceStatus.ANULADA_PRE_TRANSMISION },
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

    let expectedCash = new Decimal(shift.openingFloat.toString());
    let expectedCards = new Decimal(0);
    let expectedTransfers = new Decimal(0);
    let expectedChecks = new Decimal(0);

    const accumulate = (method: PaymentMethod, rawAmount: string) => {
      const val = new Decimal(rawAmount);
      if (method === PaymentMethod.EFECTIVO) {
        expectedCash = expectedCash.plus(val);
      } else if (
        method === PaymentMethod.TARJETA_DEBITO ||
        method === PaymentMethod.TARJETA_CREDITO
      ) {
        expectedCards = expectedCards.plus(val);
      } else if (method === PaymentMethod.TRANSFERENCIA) {
        expectedTransfers = expectedTransfers.plus(val);
      } else if (method === PaymentMethod.CHEQUE) {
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
      expectedCash = expectedCash.minus(new Decimal(d.amount.toString()));
    }
    for (const cn of cashRefunds) {
      expectedCash = expectedCash.minus(new Decimal(cn.totalAmount.toString()));
    }

    return { expectedCash, expectedCards, expectedTransfers, expectedChecks };
  }
}