import { Inject, Injectable } from '@nestjs/common';
import { InvoiceStatus } from '@prisma/client';
import { createHash } from 'crypto';
import {
  AUDIT_LOGGER_PORT,
  AuditLoggerPort,
} from '../../../shared/application/ports';
import { DomainError } from '../../../shared/domain/domain-error';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { AuthenticatedUser } from '../../security/domain/auth.types';
import {
  CreatePosInvoiceInput,
  PosInvoicingUseCase,
} from './pos-invoicing.use-case';

export interface OfflineSyncItemResult {
  idempotencyKey: string;
  status: 'SYNCED' | 'FAILED';
  invoiceId?: string;
  fullNumber?: string;
  idempotentReplay?: boolean;
  error?: DomainError;
}

@Injectable()
export class OfflineContingencyUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly posInvoicing: PosInvoicingUseCase,
    @Inject(AUDIT_LOGGER_PORT)
    private readonly auditLogger: AuditLoggerPort,
  ) {}

  /**
   * Procesa la cola offline de un terminal POS en orden cronológico estricto FIFO (RNF-02, CB-01).
   * Cada factura entra con `isContingency: true` y su `idempotencyKey` local.
   */
  async syncOfflineBatch(
    actor: AuthenticatedUser,
    batch: CreatePosInvoiceInput[],
    ipAddress?: string,
  ): Promise<{
    totalReceived: number;
    syncedCount: number;
    failedCount: number;
    results: OfflineSyncItemResult[];
  }> {
    const results: OfflineSyncItemResult[] = [];
    let syncedCount = 0;
    let failedCount = 0;

    for (const item of batch) {
      const res = await this.posInvoicing.createInvoice(
        actor,
        { ...item, isContingency: true },
        ipAddress,
      );

      if (res.isOk) {
        syncedCount += 1;
        results.push({
          idempotencyKey: item.idempotencyKey,
          status: 'SYNCED',
          invoiceId: String(res.value.id),
          fullNumber: String(res.value.fullNumber),
          idempotentReplay: Boolean(res.value.idempotentReplay),
        });
      } else {
        failedCount += 1;
        results.push({
          idempotencyKey: item.idempotencyKey,
          status: 'FAILED',
          error: res.error,
        });
      }
    }

    return {
      totalReceived: batch.length,
      syncedCount,
      failedCount,
      results,
    };
  }

  /**
   * Transmite en orden estricto al ente fiscal (DIAN) todas las facturas pendientes
   * (`EMITIDA_LOCAL` o `CONTINGENCIA_PENDIENTE`) generando su CUFE (CB-01).
   */
  async transmitPendingElectronicInvoices(
    actor: AuthenticatedUser,
    branchId?: string,
    ipAddress?: string,
  ) {
    const pending = await this.prisma.invoice.findMany({
      where: {
        status: {
          in: [
            InvoiceStatus.EMITIDA_LOCAL,
            InvoiceStatus.CONTINGENCIA_PENDIENTE,
          ],
        },
        ...(branchId ? { branchId } : {}),
      },
      orderBy: [{ issuedAt: 'asc' }, { consecutive: 'asc' }],
      take: 100,
    });

    const transmitted: Array<{ invoiceId: string; fullNumber: string; cufe: string }> =
      [];

    for (const inv of pending) {
      // Simulación determinista de CUFE SHA-384 (puerto intercambiable con proveedor DIAN real)
      const cufe = createHash('sha384')
        .update(
          `${inv.fullNumber}|${inv.issuedAt.toISOString()}|${inv.grandTotal.toString()}|NOHEMI`,
        )
        .digest('hex');

      await this.prisma.invoice.update({
        where: { id: inv.id },
        data: {
          status: InvoiceStatus.TRANSMITIDA_DIAN,
          cufe,
        },
      });

      await this.auditLogger.log({
        userId: actor.userId,
        branchId: inv.branchId,
        ipAddress,
        module: 'SALES_FISCAL_SYNC',
        action: 'INVOICE_TRANSMITTED_TO_DIAN',
        entityName: 'Invoice',
        entityId: inv.id,
        beforeData: { status: inv.status },
        afterData: { status: InvoiceStatus.TRANSMITIDA_DIAN, cufe },
      });

      transmitted.push({
        invoiceId: inv.id,
        fullNumber: inv.fullNumber,
        cufe,
      });
    }

    return {
      transmittedCount: transmitted.length,
      transmitted,
    };
  }
}