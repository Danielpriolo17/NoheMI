import { Inject, Injectable } from '@nestjs/common';
import {
  CashShiftStatus,
  InvoiceStatus,
  TransferStatus,
} from '@prisma/client';
import {
  AUDIT_LOGGER_PORT,
  AuditLoggerPort,
} from '../../../shared/application/ports';
import { Decimal } from '../../../shared/domain/decimal';
import { DomainError, domainError } from '../../../shared/domain/domain-error';
import { err, ok, Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { AuthenticatedUser } from '../../security/domain/auth.types';

@Injectable()
export class PeriodClosingUseCase {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(AUDIT_LOGGER_PORT)
    private readonly auditLogger: AuditLoggerPort,
  ) {}

  /**
   * RF-31: Cierre definitivo de periodo contable mensual/fiscal.
   * Valida previamente:
   * 1. Todas las cajas del periodo están cerradas.
   * 2. Todas las facturas electrónicas/contingencia del periodo fueron transmitidas a DIAN.
   * 3. Todos los traslados del periodo fueron conciliados (ninguno sigue EN_TRANSITO).
   */
  async closeAccountingPeriod(
    actor: AuthenticatedUser,
    input: { year: number; month: number },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const periodStart = new Date(input.year, input.month - 1, 1, 0, 0, 0, 0);
    const periodEnd = new Date(input.year, input.month, 0, 23, 59, 59, 999);

    const existing = await this.prisma.accountingPeriod.findUnique({
      where: { year_month: { year: input.year, month: input.month } },
    });
    if (existing?.isClosed) {
      return err(
        domainError(
          'PERIOD_CLOSED',
          `El periodo ${input.year}-${String(input.month).padStart(2, '0')} ya fue cerrado definitivamente.`,
          409,
        ),
      );
    }

    const [openShiftsCount, pendingDianCount, inTransitTransfersCount] =
      await Promise.all([
        this.prisma.cashShift.count({
          where: {
            status: CashShiftStatus.ABIERTO,
            openedAt: { gte: periodStart, lte: periodEnd },
          },
        }),
        this.prisma.invoice.count({
          where: {
            status: {
              in: [
                InvoiceStatus.EMITIDA_LOCAL,
                InvoiceStatus.CONTINGENCIA_PENDIENTE,
              ],
            },
            issuedAt: { gte: periodStart, lte: periodEnd },
          },
        }),
        this.prisma.stockTransfer.count({
          where: {
            status: TransferStatus.EN_TRANSITO,
            dispatchedAt: { gte: periodStart, lte: periodEnd },
          },
        }),
      ]);

    const blockers: string[] = [];
    if (openShiftsCount > 0) {
      blockers.push(`Existen ${openShiftsCount} turno(s) de caja aún ABIERTOS en el periodo.`);
    }
    if (pendingDianCount > 0) {
      blockers.push(
        `Existen ${pendingDianCount} factura(s) pendientes de transmisión electrónica DIAN.`,
      );
    }
    if (inTransitTransfersCount > 0) {
      blockers.push(
        `Existen ${inTransitTransfersCount} traslado(s) EN_TRANSITO sin conciliar.`,
      );
    }

    if (blockers.length > 0) {
      return err(
        domainError(
          'CONFLICT',
          'No se puede ejecutar el cierre de periodo hasta resolver las validaciones pendientes (RF-31).',
          409,
          { blockers },
        ),
      );
    }

    const closedPeriod = await this.prisma.accountingPeriod.upsert({
      where: { year_month: { year: input.year, month: input.month } },
      update: {
        isClosed: true,
        closedBy: actor.userId,
        closedAt: new Date(),
      },
      create: {
        year: input.year,
        month: input.month,
        isClosed: true,
        closedBy: actor.userId,
        closedAt: new Date(),
      },
    });

    const auxiliaryBooks = await this.buildFiscalAuxiliaryPackage(
      input.year,
      input.month,
    );

    await this.auditLogger.log({
      userId: actor.userId,
      branchId: actor.branchId,
      ipAddress,
      module: 'BI_CLOSING',
      action: 'ACCOUNTING_PERIOD_CLOSED',
      entityName: 'AccountingPeriod',
      entityId: closedPeriod.id,
      afterData: {
        year: input.year,
        month: input.month,
        summary: auxiliaryBooks.summary,
      },
    });

    return ok({
      periodId: closedPeriod.id,
      year: closedPeriod.year,
      month: closedPeriod.month,
      isClosed: closedPeriod.isClosed,
      closedAt: closedPeriod.closedAt?.toISOString(),
      fiscalPackage: auxiliaryBooks,
    });
  }

  /**
   * Genera libros auxiliares fiscales (ventas, compras, IVA, retenciones, inventario valorizado)
   * y exportación estandarizada CSV para integración contable (RF-31).
   */
  async buildFiscalAuxiliaryPackage(year: number, month: number) {
    const start = new Date(year, month - 1, 1, 0, 0, 0, 0);
    const end = new Date(year, month, 0, 23, 59, 59, 999);

    const [invoices, creditNotes, receipts, expenses, balances] =
      await Promise.all([
        this.prisma.invoice.findMany({
          where: {
            status: { not: InvoiceStatus.ANULADA_PRE_TRANSMISION },
            issuedAt: { gte: start, lte: end },
          },
          include: {
            customer: { select: { taxId: true, fullName: true } },
          },
          orderBy: { issuedAt: 'asc' },
        }),
        this.prisma.creditNote.findMany({
          where: { createdAt: { gte: start, lte: end } },
          include: { invoice: { select: { fullNumber: true } } },
        }),
        this.prisma.goodsReceipt.findMany({
          where: {
            status: 'APROBADA',
            createdAt: { gte: start, lte: end },
          },
          include: {
            purchaseOrder: {
              include: { supplier: { select: { taxId: true, businessName: true } } },
            },
            items: true,
          },
        }),
        this.prisma.expense.findMany({
          where: { expenseDate: { gte: start, lte: end } },
        }),
        this.prisma.inventoryBalance.findMany({
          where: { physicalQty: { gt: 0 } },
        }),
      ]);

    const salesSubtotal = invoices.reduce(
      (acc, i) => acc.plus(new Decimal(i.subtotal.toString())),
      new Decimal(0),
    );
    const salesVat = invoices.reduce(
      (acc, i) => acc.plus(new Decimal(i.taxTotal.toString())),
      new Decimal(0),
    );
    const salesRetentions = invoices.reduce(
      (acc, i) => acc.plus(new Decimal(i.retentionTotal.toString())),
      new Decimal(0),
    );
    const creditNotesTotal = creditNotes.reduce(
      (acc, cn) => acc.plus(new Decimal(cn.totalAmount.toString())),
      new Decimal(0),
    );
    const purchasesTotal = receipts.reduce((acc, r) => {
      const rSum = r.items.reduce(
        (s, item) =>
          s.plus(
            new Decimal(item.countedQtyInBase.toString()).times(
              new Decimal(item.landedUnitCost.toString()),
            ),
          ),
        new Decimal(0),
      );
      return acc.plus(rSum);
    }, new Decimal(0));

    const expensesTotal = expenses.reduce(
      (acc, e) => acc.plus(new Decimal(e.amount.toString())),
      new Decimal(0),
    );
    const inventoryValuation = balances.reduce(
      (acc, b) =>
        acc.plus(
          new Decimal(b.physicalQty.toString()).times(
            new Decimal(b.averageCost.toString()),
          ),
        ),
      new Decimal(0),
    );

    // Libro auxiliar de ventas en formato CSV estándar contable
    const csvRows = [
      'TIPO_DOC,NUMERO,FECHA,TERCERO_NIT,TERCERO_NOMBRE,SUBTOTAL,IVA,TOTAL,CUFE',
      ...invoices.map(
        (i) =>
          `FACTURA,${i.fullNumber},${i.issuedAt.toISOString().slice(0, 10)},${i.customer.taxId},"${i.customer.fullName}",${i.subtotal.toString()},${i.taxTotal.toString()},${i.grandTotal.toString()},${i.cufe ?? ''}`,
      ),
    ];

    return {
      period: `${year}-${String(month).padStart(2, '0')}`,
      summary: {
        invoicesCount: invoices.length,
        salesSubtotal: salesSubtotal.toFixed(4),
        salesVatGenerated: salesVat.toFixed(4),
        salesRetentions: salesRetentions.toFixed(4),
        creditNotesTotal: creditNotesTotal.toFixed(4),
        purchasesLandedTotal: purchasesTotal.toFixed(4),
        operatingExpensesTotal: expensesTotal.toFixed(4),
        closingInventoryValuation: inventoryValuation.toFixed(4),
      },
      salesAuxiliaryCsv: csvRows.join('\n'),
    };
  }

  async listPeriods() {
    return this.prisma.accountingPeriod.findMany({
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
    });
  }
}