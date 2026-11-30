import { Inject, Injectable } from '@nestjs/common';
import {
  InvoiceDeliveryMode,
  InvoiceStatus,
  KardexMovementType,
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
import { AuthenticatedUser } from '../../security/domain/auth.types';

export interface IssueCustodyVoucherInput {
  invoiceId: string;
  pickedUpByName: string;
  pickedUpByDoc: string;
  signatureUrl?: string;
  items: Array<{
    invoiceItemId: string;
    qtyInBase: number;
  }>;
}

interface AuthorizedPickupRecord {
  documentNumber: string;
  fullName: string;
}

@Injectable()
export class CustodyUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ledger: InventoryLedgerService,
    @Inject(UNIT_OF_WORK_PORT)
    private readonly uow: UnitOfWorkPort,
    @Inject(AUDIT_LOGGER_PORT)
    private readonly auditLogger: AuditLoggerPort,
  ) {}

  /**
   * Emite un Vale de Retiro Parcial (RF-15):
   * - Valida que la persona que retira esté autorizada (si el cliente definió lista de autorizados).
   * - Garantiza que nunca se entregue más de lo facturado/pendiente en custodia.
   * - Rebaja `custodyQty` y `physicalQty` en el Kardex de forma atómica.
   */
  async issuePartialDeliveryVoucher(
    actor: AuthenticatedUser,
    input: IssueCustodyVoucherInput,
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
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
      return err(domainError('NOT_FOUND', 'Factura no encontrada.', 404));
    }

    if (invoice.deliveryMode !== InvoiceDeliveryMode.ENTREGA_PARCIAL_CUSTODIA) {
      return err(
        domainError(
          'VALIDATION_ERROR',
          `La factura ${invoice.fullNumber} no corresponde a modalidad de entrega parcial / custodia.`,
          400,
        ),
      );
    }

    if (
      invoice.status === InvoiceStatus.ANULADA_PRE_TRANSMISION ||
      invoice.status === InvoiceStatus.CON_NOTA_CREDITO_TOTAL
    ) {
      return err(
        domainError(
          'CONFLICT',
          `La factura ${invoice.fullNumber} está anulada o totalmente acreditada.`,
          409,
        ),
      );
    }

    // Validar persona autorizada para retirar material si el cliente configuró lista (RF-12 / RF-15)
    const authorizedList = Array.isArray(invoice.customer.authorizedPickups)
      ? (invoice.customer.authorizedPickups as unknown as AuthorizedPickupRecord[])
      : [];

    if (authorizedList.length > 0) {
      const cleanDoc = input.pickedUpByDoc.trim().toUpperCase();
      const isAuthorized =
        cleanDoc === invoice.customer.taxId.trim().toUpperCase() ||
        authorizedList.some(
          (a) => a.documentNumber.trim().toUpperCase() === cleanDoc,
        );

      if (!isAuthorized) {
        return err(
          domainError(
            'FORBIDDEN',
            `La identificación '${input.pickedUpByDoc}' no figura como persona autorizada para retirar material de ${invoice.customer.fullName}.`,
            403,
          ),
        );
      }
    }

    const itemMap = new Map(invoice.items.map((i) => [i.id, i]));
    const voucherNumber = `VAL-${Date.now()}`;

    return this.uow.runInTransaction<Result<Record<string, unknown>, DomainError>>(
      async (tx) => {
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

        const deliveredSummary: Array<{
          invoiceItemId: string;
          sku: string;
          deliveredNow: string;
          remainingCustody: string;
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

          const qtyNow = new Decimal(reqItem.qtyInBase);
          const pending = new Decimal(invItem.custodyPendingInBase.toString());

          if (qtyNow.lte(0) || qtyNow.gt(pending)) {
            return err(
              domainError(
                'VALIDATION_ERROR',
                `Cantidad a retirar (${qtyNow.toFixed(4)}) excede el saldo en custodia (${pending.toFixed(4)}) para SKU ${invItem.product.sku}.`,
                400,
              ),
            );
          }

          // Rebajar inventario físico de custodia (si es kit, rebaja cada componente)
          if (invItem.product.isKit) {
            for (const comp of invItem.product.kitComponents) {
              const compQty = new Decimal(comp.quantityInBase.toString()).times(qtyNow);
              const exitRes = await this.ledger.applyExit(tx, {
                productId: comp.componentId,
                warehouseId: invItem.warehouseId,
                quantityInBase: compQty,
                movementType: KardexMovementType.ENTREGA_CUSTODIA,
                documentType: 'CUSTODY_VOUCHER',
                documentId: voucher.id,
                documentNumber: voucherNumber,
                userId: actor.userId,
                fromCustody: true,
                allowWhenSalesBlocked: true,
                notes: `Retiro parcial kit factura ${invoice.fullNumber}`,
              });
              if (exitRes.isErr) return err(exitRes.error);
            }
          } else {
            const exitRes = await this.ledger.applyExit(tx, {
              productId: invItem.productId,
              warehouseId: invItem.warehouseId,
              quantityInBase: qtyNow,
              movementType: KardexMovementType.ENTREGA_CUSTODIA,
              documentType: 'CUSTODY_VOUCHER',
              documentId: voucher.id,
              documentNumber: voucherNumber,
              userId: actor.userId,
              fromCustody: true,
              allowWhenSalesBlocked: true,
              notes: `Retiro parcial factura ${invoice.fullNumber} — Retira: ${input.pickedUpByName}`,
            });
            if (exitRes.isErr) return err(exitRes.error);
          }

          const nextDelivered = new Decimal(invItem.deliveredQtyInBase.toString()).plus(
            qtyNow,
          );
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

        await this.auditLogger.log(
          {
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
          },
          tx,
        );

        return ok({
          voucherId: voucher.id,
          voucherNumber,
          invoiceId: invoice.id,
          invoiceNumber: invoice.fullNumber,
          pickedUpByName: voucher.pickedUpByName,
          pickedUpByDoc: voucher.pickedUpByDoc,
          items: deliveredSummary,
        });
      },
    );
  }

  /**
   * Estado de cuenta de material en custodia pendiente por retirar + alerta de antigüedad (RF-15).
   */
  async getPendingCustodyReport(params: {
    customerId?: string;
    maxStorageDays?: number;
  }) {
    const policyDays = params.maxStorageDays ?? 30;
    const invoices = await this.prisma.invoice.findMany({
      where: {
        deliveryMode: InvoiceDeliveryMode.ENTREGA_PARCIAL_CUSTODIA,
        status: {
          notIn: [
            InvoiceStatus.ANULADA_PRE_TRANSMISION,
            InvoiceStatus.CON_NOTA_CREDITO_TOTAL,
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
}