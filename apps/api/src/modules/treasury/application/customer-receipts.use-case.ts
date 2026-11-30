import { Inject, Injectable } from '@nestjs/common';
import { PaymentMethod } from '@prisma/client';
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

export interface CreateCustomerReceiptInput {
  customerId: string;
  cashShiftId?: string;
  paymentMethod: PaymentMethod;
  amount: number;
  retentionAmount?: number;
  isAdvance?: boolean;
  referenceNumber?: string;
  // Si se omite y isAdvance=false, aplica automáticamente FIFO a facturas más antiguas (RF-21)
  allocations?: Array<{ accountReceivableId: string; amount: number }>;
}

@Injectable()
export class CustomerReceiptsUseCase {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(UNIT_OF_WORK_PORT)
    private readonly uow: UnitOfWorkPort,
    @Inject(AUDIT_LOGGER_PORT)
    private readonly auditLogger: AuditLoggerPort,
  ) {}

  async registerReceipt(
    actor: AuthenticatedUser,
    input: CreateCustomerReceiptInput,
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const amount = new Decimal(input.amount);
    const retention = new Decimal(input.retentionAmount ?? 0);
    if (amount.lte(0) || retention.isNegative()) {
      return err(
        domainError('VALIDATION_ERROR', 'Monto de recaudo o retención inválido.', 400),
      );
    }

    if (
      input.paymentMethod === PaymentMethod.TRANSFERENCIA &&
      !input.referenceNumber?.trim()
    ) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          'Los recaudos por transferencia requieren número de referencia único.',
          400,
        ),
      );
    }

    const customer = await this.prisma.customer.findUnique({
      where: { id: input.customerId },
    });
    if (!customer || !customer.isActive) {
      return err(domainError('NOT_FOUND', 'Cliente no encontrado o inactivo.', 404));
    }

    if (input.referenceNumber?.trim()) {
      const dup = await this.prisma.customerReceipt.findUnique({
        where: { referenceNumber: input.referenceNumber.trim() },
      });
      if (dup) {
        return err(
          domainError(
            'DUPLICATE_PAYMENT_REFERENCE',
            `La referencia bancaria '${input.referenceNumber}' ya fue registrada en otro recibo.`,
            409,
          ),
        );
      }
    }

    const receiptNumber = `RC-${Date.now()}`;
    const totalCreditPower = amount.plus(retention);

    return this.uow.runInTransaction<Result<Record<string, unknown>, DomainError>>(
      async (tx) => {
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

        const appliedSummary: Array<{
          accountReceivableId: string;
          invoiceId: string;
          appliedAmount: string;
          remainingBalance: string;
          newStatus: string;
        }> = [];

        let creditReleased = new Decimal(0);
        let addedToAdvance = new Decimal(0);

        if (input.isAdvance) {
          addedToAdvance = totalCreditPower;
        } else {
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
            orderBy: { dueDate: 'asc' }, // FIFO estricto (más antiguas primero)
          });

          const requestedMap = new Map(
            (input.allocations ?? []).map((a) => [
              a.accountReceivableId,
              new Decimal(a.amount),
            ]),
          );

          for (const ar of openReceivables) {
            if (remainingToApply.lte(0)) break;

            const currentBal = new Decimal(ar.balanceAmount.toString());
            const cap =
              requestedMap.size > 0
                ? Decimal.min(
                    requestedMap.get(ar.id) ?? new Decimal(0),
                    remainingToApply,
                  )
                : remainingToApply;

            const toApply = Decimal.min(currentBal, cap);
            if (toApply.lte(0)) continue;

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

          // Cualquier excedente sobre la deuda vigente pasa a saldo a favor / anticipo
          if (remainingToApply.gt(0)) {
            addedToAdvance = remainingToApply;
          }
        }

        // Recalcular si aún conserva facturas vencidas por encima de los días de gracia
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

        const nextCreditUsed = Decimal.max(
          0,
          new Decimal(customer.creditUsed.toString()).minus(creditReleased),
        );
        const nextAdvanceBalance = new Decimal(
          customer.advanceBalance.toString(),
        ).plus(addedToAdvance);

        await tx.customer.update({
          where: { id: customer.id },
          data: {
            creditUsed: nextCreditUsed.toFixed(4),
            advanceBalance: nextAdvanceBalance.toFixed(4),
            isBlockedForOverdue: stillOverdueCount > 0,
          },
        });

        // Outbox para liquidación de comisiones sobre venta recaudada (RF-26)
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

        await this.auditLogger.log(
          {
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
              unblockedFromOverdue:
                customer.isBlockedForOverdue && stillOverdueCount === 0,
            },
          },
          tx,
        );

        return ok({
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
      },
    );
  }
}