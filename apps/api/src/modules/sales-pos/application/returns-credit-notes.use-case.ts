import { Inject, Injectable } from '@nestjs/common';
import {
  CashShiftStatus,
  InvoiceDeliveryMode,
  InvoiceStatus,
  KardexMovementType,
  WarehouseType,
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
import { InventoryLedgerService } from '../../inventory/application/inventory-ledger.service';
import { FiscalSequenceService } from '../../security/application/fiscal-sequence.service';
import { SupervisorOverrideUseCase } from '../../security/application/supervisor-override.use-case';
import { AuthenticatedUser } from '../../security/domain/auth.types';

export type RefundDestinationType =
  | 'CARTERA'
  | 'SALDO_A_FAVOR'
  | 'EFECTIVO'
  | 'TRANSFERENCIA';

export interface CreateCreditNoteInput {
  invoiceId: string;
  reason: string;
  isCustodyCancelOnly: boolean; // CB-06: cancela saldo en custodia sin reingreso físico
  refundDestination: RefundDestinationType;
  warehouseVerifiedByUserId?: string; // Requerido en devoluciones físicas (RF-17)
  refundOverrideToken?: string;       // PIN supervisor si reembolsa efectivo/transferencia
  creditNoteResolutionId?: string;    // Opcional para consecutivo fiscal DIAN de NC
  items: Array<{
    invoiceItemId: string;
    returnQtyInBase: number;
    returnToDamaged?: boolean;
  }>;
}

@Injectable()
export class ReturnsCreditNotesUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: InventoryLedgerService,
    private readonly fiscalSequence: FiscalSequenceService,
    private readonly overrideUseCase: SupervisorOverrideUseCase,
    @Inject(UNIT_OF_WORK_PORT)
    private readonly uow: UnitOfWorkPort,
    @Inject(AUDIT_LOGGER_PORT)
    private readonly auditLogger: AuditLoggerPort,
  ) {}

  /**
   * Anulación controlada pre-transmisión (CB-03):
   * - Prohibido borrado físico (DELETE bloqueado por trigger SQL).
   * - Permitida SOLO si `status === EMITIDA_LOCAL` y el turno de caja sigue ABIERTO.
   * - Exige PIN de supervisor (`VOID_PRE_TRANSMISSION_INVOICE`) y motivo obligatorio.
   */
  async voidPreTransmissionInvoice(
    actor: AuthenticatedUser,
    input: {
      invoiceId: string;
      reason: string;
      supervisorOverrideToken: string;
    },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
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
      return err(domainError('NOT_FOUND', 'Factura no encontrada.', 404));
    }

    if (invoice.status !== InvoiceStatus.EMITIDA_LOCAL) {
      return err(
        domainError(
          'CONFLICT',
          `CB-03: La factura ${invoice.fullNumber} está en estado ${invoice.status}. Tras transmisión fiscal o contingencia debe emitir una Nota Crédito.`,
          409,
        ),
      );
    }

    if (invoice.cashShift.status !== CashShiftStatus.ABIERTO) {
      return err(
        domainError(
          'CONFLICT',
          'CB-03: El turno de caja ya fue cerrado. La única vía válida es emitir una Nota Crédito auditable.',
          409,
        ),
      );
    }

    // No se puede anular si la mercancía ya salió por portería
    if (invoice.dispatchOrders.some((d) => d.gatePassBurnedAt !== null)) {
      return err(
        domainError(
          'CONFLICT',
          'La mercancía ya registró salida en portería. Debe procesar una Devolución física con Nota Crédito (RF-17).',
          409,
        ),
      );
    }

    const verified = await this.overrideUseCase.verifyAndConsume({
      overrideToken: input.supervisorOverrideToken,
      expectedRequesterId: actor.userId,
      expectedActionCode: 'VOID_PRE_TRANSMISSION_INVOICE',
      expectedReferenceId: invoice.id,
    });
    if (verified.isErr) return err(verified.error);

    return this.uow.runInTransaction<Result<Record<string, unknown>, DomainError>>(
      async (tx) => {
        const isCustody =
          invoice.deliveryMode === InvoiceDeliveryMode.ENTREGA_PARCIAL_CUSTODIA;

        for (const item of invoice.items) {
          const soldQty = new Decimal(item.soldQtyInBase.toString());
          const unitCost = new Decimal(item.unitCostSnapshot.toString());

          if (isCustody) {
            // Reversa de reserva en custodia
            if (item.product.isKit) {
              for (const comp of item.product.kitComponents) {
                const res = await this.ledger.applyExit(tx, {
                  productId: comp.componentId,
                  warehouseId: item.warehouseId,
                  quantityInBase: new Decimal(comp.quantityInBase.toString()).times(soldQty),
                  movementType: KardexMovementType.CANCELACION_CUSTODIA,
                  documentType: 'INVOICE_VOID',
                  documentId: invoice.id,
                  documentNumber: invoice.fullNumber,
                  userId: actor.userId,
                  fromCustody: true,
                  allowWhenSalesBlocked: true,
                  notes: `Anulación pre-transmisión: ${input.reason}`,
                });
                if (res.isErr) return err(res.error);
              }
            } else {
              const res = await this.ledger.applyExit(tx, {
                productId: item.productId,
                warehouseId: item.warehouseId,
                quantityInBase: soldQty,
                movementType: KardexMovementType.CANCELACION_CUSTODIA,
                documentType: 'INVOICE_VOID',
                documentId: invoice.id,
                documentNumber: invoice.fullNumber,
                userId: actor.userId,
                fromCustody: true,
                allowWhenSalesBlocked: true,
                notes: `Anulación pre-transmisión: ${input.reason}`,
              });
              if (res.isErr) return err(res.error);
            }
          } else {
            // Reingreso normal al stock vendible
            if (item.product.isKit) {
              for (const comp of item.product.kitComponents) {
                const res = await this.ledger.applyEntry(tx, {
                  productId: comp.componentId,
                  warehouseId: item.warehouseId,
                  quantityInBase: new Decimal(comp.quantityInBase.toString()).times(soldQty),
                  unitCost,
                  movementType: KardexMovementType.DEVOLUCION_VENTA_VENDIBLE,
                  documentType: 'INVOICE_VOID',
                  documentId: invoice.id,
                  documentNumber: invoice.fullNumber,
                  userId: actor.userId,
                  recalculateCpp: false,
                  notes: `Anulación pre-transmisión kit: ${input.reason}`,
                });
                if (res.isErr) return err(res.error);
              }
            } else {
              const res = await this.ledger.applyEntry(tx, {
                productId: item.productId,
                warehouseId: item.warehouseId,
                quantityInBase: soldQty,
                unitCost,
                movementType: KardexMovementType.DEVOLUCION_VENTA_VENDIBLE,
                documentType: 'INVOICE_VOID',
                documentId: invoice.id,
                documentNumber: invoice.fullNumber,
                userId: actor.userId,
                recalculateCpp: false,
                notes: `Anulación pre-transmisión: ${input.reason}`,
              });
              if (res.isErr) return err(res.error);
            }
          }
        }

        // Liberar seriales vinculados a la factura
        await tx.productSerial.updateMany({
          where: { invoiceId: invoice.id },
          data: { status: 'IN_STOCK', invoiceId: null },
        });

        // Reversar CxC y liberar cupo si fue a crédito
        if (invoice.receivable) {
          const recBal = new Decimal(invoice.receivable.balanceAmount.toString());
          await tx.accountReceivable.update({
            where: { id: invoice.receivable.id },
            data: { balanceAmount: '0.0000', status: 'PAGADA' },
          });
          await tx.customer.update({
            where: { id: invoice.customerId },
            data: {
              creditUsed: Decimal.max(
                0,
                new Decimal(invoice.customer.creditUsed.toString()).minus(recBal),
              ).toFixed(4),
            },
          });
        }

        await tx.invoice.update({
          where: { id: invoice.id },
          data: { status: InvoiceStatus.ANULADA_PRE_TRANSMISION },
        });

        await this.auditLogger.log(
          {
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
              status: InvoiceStatus.ANULADA_PRE_TRANSMISION,
              reason: input.reason,
            },
          },
          tx,
        );

        return ok({
          invoiceId: invoice.id,
          fullNumber: invoice.fullNumber,
          status: InvoiceStatus.ANULADA_PRE_TRANSMISION,
          approvedBySupervisorId: verified.value.approverId,
        });
      },
    );
  }

  /**
   * Emisión de Nota Crédito por Devolución o Cancelación de Custodia (RF-17, CB-03, CB-06):
   * - Exige verificación física de bodega (salvo `isCustodyCancelOnly: true` según CB-06).
   * - Prohíbe devolver fracciones/componentes sueltos de un Kit (CB-06).
   * - Permite reingreso a stock vendible o a bodega de cuarentena/averías.
   * - Ajusta cartera/saldo a favor y emite evento de ajuste proporcional de comisión del vendedor.
   */
  async issueCreditNote(
    actor: AuthenticatedUser,
    input: CreateCreditNoteInput,
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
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
      return err(domainError('NOT_FOUND', 'Factura original no encontrada.', 404));
    }

    if (
      invoice.status === InvoiceStatus.ANULADA_PRE_TRANSMISION ||
      invoice.status === InvoiceStatus.CON_NOTA_CREDITO_TOTAL
    ) {
      return err(
        domainError(
          'CONFLICT',
          `La factura ${invoice.fullNumber} ya fue anulada o acreditada en su totalidad.`,
          409,
        ),
      );
    }

    if (
      input.isCustodyCancelOnly &&
      invoice.deliveryMode !== InvoiceDeliveryMode.ENTREGA_PARCIAL_CUSTODIA
    ) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          'La cancelación de custodia (CB-06) solo aplica a facturas con entrega parcial.',
          400,
        ),
      );
    }

    // RF-17: Toda devolución física exige verificación previa de bodega
    if (!input.isCustodyCancelOnly && !input.warehouseVerifiedByUserId) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          'RF-17: Se requiere confirmación de inspección física por parte del bodeguero (warehouseVerifiedByUserId) antes de emitir la Nota Crédito.',
          400,
        ),
      );
    }

    // Reembolso en efectivo/transferencia requiere aprobación gerencial o PIN supervisor
    let refundSupervisorId: string | null = null;
    if (
      (input.refundDestination === 'EFECTIVO' ||
        input.refundDestination === 'TRANSFERENCIA') &&
      !actor.canApproveOverride
    ) {
      if (!input.refundOverrideToken) {
        return err(
          domainError(
            'SUPERVISOR_OVERRIDE_REQUIRED',
            'Reembolsos en efectivo o transferencia requieren autorización gerencial (APPROVE_RETURN_REFUND).',
            403,
          ),
        );
      }
      const verifiedRefund = await this.overrideUseCase.verifyAndConsume({
        overrideToken: input.refundOverrideToken,
        expectedRequesterId: actor.userId,
        expectedActionCode: 'APPROVE_RETURN_REFUND',
        expectedReferenceId: invoice.id,
      });
      if (verifiedRefund.isErr) return err(verifiedRefund.error);
      refundSupervisorId = verifiedRefund.value.approverId;
    }

    // Calcular cantidades previamente devueltas en otras Notas Crédito de la misma factura
    const alreadyReturnedByProduct = new Map<string, Decimal>();
    for (const cn of invoice.creditNotes) {
      for (const cni of cn.items) {
        const prev = alreadyReturnedByProduct.get(cni.productId) ?? new Decimal(0);
        alreadyReturnedByProduct.set(
          cni.productId,
          prev.plus(new Decimal(cni.returnedQty.toString())),
        );
      }
    }

    const itemMap = new Map(invoice.items.map((i) => [i.id, i]));

    // Buscar bodega de cuarentena de la sede por si algún ítem vuelve averiado
    const quarantineWarehouse = await this.prisma.warehouse.findFirst({
      where: {
        branchId: invoice.branchId,
        type: WarehouseType.CUARENTENA_AVERIAS,
        isActive: true,
      },
    });

    return this.uow.runInTransaction<Result<Record<string, unknown>, DomainError>>(
      async (tx) => {
        let creditNoteNumber = `NC-${Date.now()}`;
        if (input.creditNoteResolutionId) {
          const seq = await this.fiscalSequence.allocateNext(
            tx,
            input.creditNoteResolutionId,
          );
          if (seq.isErr) return err(seq.error);
          creditNoteNumber = seq.value.fullNumber;
        }

        let totalCreditAmount = new Decimal(0);
        const preparedCnItems: Array<{
          invItem: (typeof invoice.items)[number];
          returnQty: Decimal;
          returnToDamaged: boolean;
          unitRefund: Decimal;
          lineTotal: Decimal;
        }> = [];

        for (const reqItem of input.items) {
          const invItem = itemMap.get(reqItem.invoiceItemId);
          if (!invItem) {
            return err(
              domainError(
                'VALIDATION_ERROR',
                `El ítem ${reqItem.invoiceItemId} no pertenece a la factura ${invoice.fullNumber}.`,
                400,
              ),
            );
          }

          const returnQty = new Decimal(reqItem.returnQtyInBase);
          if (returnQty.lte(0)) {
            return err(
              domainError('VALIDATION_ERROR', 'La cantidad a devolver debe ser mayor a cero.', 400),
            );
          }

          // Regla CB-06 para Kits: exige devolución de unidades enteras completas del kit
          if (invItem.product.isKit && !returnQty.isInteger()) {
            return err(
              domainError(
                'KIT_PARTIAL_RETURN_FORBIDDEN',
                `CB-06: No se permite devolución fraccionada de componentes de un Kit (${invItem.product.sku}). Debe devolver el kit completo.`,
                422,
              ),
            );
          }

          const prevReturned =
            alreadyReturnedByProduct.get(invItem.productId) ?? new Decimal(0);

          if (input.isCustodyCancelOnly) {
            const custodyPending = new Decimal(
              invItem.custodyPendingInBase.toString(),
            );
            if (returnQty.gt(custodyPending)) {
              return err(
                domainError(
                  'VALIDATION_ERROR',
                  `CB-06: Solo puede cancelar hasta ${custodyPending.toFixed(4)} unidades pendientes en custodia para ${invItem.product.sku}.`,
                  400,
                ),
              );
            }
          } else {
            const delivered = new Decimal(invItem.deliveredQtyInBase.toString());
            const maxReturnable = delivered.minus(prevReturned);
            if (returnQty.gt(maxReturnable)) {
              return err(
                domainError(
                  'VALIDATION_ERROR',
                  `RF-17: La cantidad a devolver (${returnQty.toFixed(4)}) supera lo efectivamente entregado y disponible (${maxReturnable.toFixed(4)}) para ${invItem.product.sku}.`,
                  400,
                ),
              );
            }
          }

          const soldInBase = new Decimal(invItem.soldQtyInBase.toString());
          const unitRefund = new Decimal(invItem.lineTotal.toString()).dividedBy(
            soldInBase,
          );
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
          const unitCost = new Decimal(invItem.unitCostSnapshot.toString());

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
            // CB-06: Libera stock de custodia a disponible sin reingreso físico
            if (invItem.product.isKit) {
              for (const comp of invItem.product.kitComponents) {
                const res = await this.ledger.applyExit(tx, {
                  productId: comp.componentId,
                  warehouseId: invItem.warehouseId,
                  quantityInBase: new Decimal(comp.quantityInBase.toString()).times(
                    returnQty,
                  ),
                  movementType: KardexMovementType.CANCELACION_CUSTODIA,
                  documentType: 'CREDIT_NOTE',
                  documentId: creditNote.id,
                  documentNumber: creditNoteNumber,
                  userId: actor.userId,
                  fromCustody: true,
                  allowWhenSalesBlocked: true,
                  notes: `Cancelación custodia CB-06 — ${input.reason}`,
                });
                if (res.isErr) return err(res.error);
              }
            } else {
              const res = await this.ledger.applyExit(tx, {
                productId: invItem.productId,
                warehouseId: invItem.warehouseId,
                quantityInBase: returnQty,
                movementType: KardexMovementType.CANCELACION_CUSTODIA,
                documentType: 'CREDIT_NOTE',
                documentId: creditNote.id,
                documentNumber: creditNoteNumber,
                userId: actor.userId,
                fromCustody: true,
                allowWhenSalesBlocked: true,
                notes: `Cancelación custodia CB-06 — ${input.reason}`,
              });
              if (res.isErr) return err(res.error);
            }

            await tx.invoiceItem.update({
              where: { id: invItem.id },
              data: {
                custodyPendingInBase: new Decimal(
                  invItem.custodyPendingInBase.toString(),
                )
                  .minus(returnQty)
                  .toFixed(4),
              },
            });
          } else {
            // Reingreso físico al almacén vendible o a bodega de cuarentena/averías (RF-17)
            const targetWarehouseId =
              returnToDamaged && quarantineWarehouse
                ? quarantineWarehouse.id
                : invItem.warehouseId;
            const movementType = returnToDamaged
              ? KardexMovementType.DEVOLUCION_VENTA_AVERIA
              : KardexMovementType.DEVOLUCION_VENTA_VENDIBLE;

            if (invItem.product.isKit) {
              for (const comp of invItem.product.kitComponents) {
                const res = await this.ledger.applyEntry(tx, {
                  productId: comp.componentId,
                  warehouseId: targetWarehouseId,
                  quantityInBase: new Decimal(comp.quantityInBase.toString()).times(
                    returnQty,
                  ),
                  unitCost,
                  movementType,
                  documentType: 'CREDIT_NOTE',
                  documentId: creditNote.id,
                  documentNumber: creditNoteNumber,
                  userId: actor.userId,
                  recalculateCpp: false,
                  notes: `Devolución kit NC ${creditNoteNumber}`,
                });
                if (res.isErr) return err(res.error);
              }
            } else {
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
              if (res.isErr) return err(res.error);
            }
          }
        }

        // Aplicar destino financiero del saldo acreditado (RF-17)
        if (input.refundDestination === 'CARTERA' && invoice.receivable) {
          const currentBal = new Decimal(invoice.receivable.balanceAmount.toString());
          const appliedToAr = Decimal.min(currentBal, totalCreditAmount);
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
              creditUsed: Decimal.max(
                0,
                new Decimal(invoice.customer.creditUsed.toString()).minus(appliedToAr),
              ).toFixed(4),
              ...(excessToAdvance.gt(0)
                ? {
                    advanceBalance: new Decimal(
                      invoice.customer.advanceBalance.toString(),
                    )
                      .plus(excessToAdvance)
                      .toFixed(4),
                  }
                : {}),
            },
          });
        } else if (input.refundDestination === 'SALDO_A_FAVOR') {
          await tx.customer.update({
            where: { id: invoice.customerId },
            data: {
              advanceBalance: new Decimal(
                invoice.customer.advanceBalance.toString(),
              )
                .plus(totalCreditAmount)
                .toFixed(4),
            },
          });
        }

        // Actualizar estado de la factura (parcial o total)
        const totalCreditedSoFar = invoice.creditNotes
          .reduce(
            (acc, cn) => acc.plus(new Decimal(cn.totalAmount.toString())),
            new Decimal(0),
          )
          .plus(totalCreditAmount);

        const nextInvoiceStatus = totalCreditedSoFar.gte(
          new Decimal(invoice.grandTotal.toString()).minus(new Decimal('0.01')),
        )
          ? InvoiceStatus.CON_NOTA_CREDITO_TOTAL
          : InvoiceStatus.CON_NOTA_CREDITO_PARCIAL;

        await tx.invoice.update({
          where: { id: invoice.id },
          data: { status: nextInvoiceStatus },
        });

        // Evento Outbox para ajuste proporcional de comisión del vendedor (RF-17 / RF-26) y DIAN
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

        await this.auditLogger.log(
          {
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
          },
          tx,
        );

        return ok({
          creditNoteId: creditNote.id,
          creditNoteNumber,
          invoiceId: invoice.id,
          invoiceNumber: invoice.fullNumber,
          invoiceStatus: nextInvoiceStatus,
          totalAmount: totalCreditAmount.toFixed(4),
          refundDestination: input.refundDestination,
          isCustodyCancelOnly: input.isCustodyCancelOnly,
        });
      },
    );
  }
}