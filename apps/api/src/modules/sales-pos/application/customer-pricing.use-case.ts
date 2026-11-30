import { Inject, Injectable } from '@nestjs/common';
import { CustomerSegment, Prisma } from '@prisma/client';
import {
  AUDIT_LOGGER_PORT,
  AuditLoggerPort,
} from '../../../shared/application/ports';
import { Decimal } from '../../../shared/domain/decimal';
import { DomainError, domainError } from '../../../shared/domain/domain-error';
import { err, ok, Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { AuthenticatedUser } from '../../security/domain/auth.types';

export interface ResolvedPriceInfo {
  productId: string;
  unitPriceInRequestedUom: Decimal;
  unitPriceInBase: Decimal;
  maxDiscountPct: Decimal;
  source: 'PRICE_LIST' | 'UOM_OVERRIDE' | 'BASE_PRICE';
}

export interface CustomerCreditStatus {
  customerId: string;
  taxId: string;
  fullName: string;
  segment: CustomerSegment;
  creditLimit: string;
  creditUsed: string;
  creditAvailable: string;
  advanceBalance: string;
  isBlockedForOverdue: boolean;
  overdueInvoicesCount: number;
  overdueAmount: string;
}

@Injectable()
export class CustomerPricingUseCase {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(AUDIT_LOGGER_PORT)
    private readonly auditLogger: AuditLoggerPort,
  ) {}

  async createPriceList(
    actor: AuthenticatedUser,
    input: { code: string; name: string; segment: CustomerSegment },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const code = input.code.trim().toUpperCase();
    const exists = await this.prisma.priceList.findUnique({ where: { code } });
    if (exists) {
      return err(
        domainError('CONFLICT', `La lista de precios ${code} ya existe.`, 409),
      );
    }

    const list = await this.prisma.priceList.create({
      data: { code, name: input.name.trim(), segment: input.segment },
    });

    await this.auditLogger.log({
      userId: actor.userId,
      branchId: actor.branchId,
      ipAddress,
      module: 'SALES_POS',
      action: 'PRICE_LIST_CREATED',
      entityName: 'PriceList',
      entityId: list.id,
      afterData: { code: list.code, segment: list.segment },
    });

    return ok(list as unknown as Record<string, unknown>);
  }

  async upsertPriceListItem(
    actor: AuthenticatedUser,
    input: {
      priceListId: string;
      productId: string;
      minQuantity: number;
      unitPrice: number;
      maxDiscountPct: number;
    },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const [list, product] = await Promise.all([
      this.prisma.priceList.findUnique({ where: { id: input.priceListId } }),
      this.prisma.product.findUnique({ where: { id: input.productId } }),
    ]);

    if (!list) return err(domainError('NOT_FOUND', 'Lista de precios no encontrada.', 404));
    if (!product) return err(domainError('NOT_FOUND', 'Producto no encontrado.', 404));

    const minQtyStr = new Decimal(input.minQuantity).toFixed(4);
    const item = await this.prisma.priceListItem.upsert({
      where: {
        priceListId_productId_minQuantity: {
          priceListId: input.priceListId,
          productId: input.productId,
          minQuantity: minQtyStr,
        },
      },
      update: {
        unitPrice: new Decimal(input.unitPrice).toFixed(4),
        maxDiscountPct: new Decimal(input.maxDiscountPct).toFixed(2),
      },
      create: {
        priceListId: input.priceListId,
        productId: input.productId,
        minQuantity: minQtyStr,
        unitPrice: new Decimal(input.unitPrice).toFixed(4),
        maxDiscountPct: new Decimal(input.maxDiscountPct).toFixed(2),
      },
    });

    await this.auditLogger.log({
      userId: actor.userId,
      branchId: actor.branchId,
      ipAddress,
      module: 'SALES_POS',
      action: 'PRICE_LIST_ITEM_UPSERTED',
      entityName: 'PriceListItem',
      entityId: item.id,
      afterData: {
        priceListId: item.priceListId,
        productId: item.productId,
        minQuantity: item.minQuantity.toString(),
        unitPrice: item.unitPrice.toString(),
      },
    });

    return ok(item as unknown as Record<string, unknown>);
  }

  async listPriceLists() {
    return this.prisma.priceList.findMany({
      include: { _count: { select: { items: true, customers: true } } },
      orderBy: { code: 'asc' },
    });
  }

  async createCustomer(
    actor: AuthenticatedUser,
    input: {
      taxId: string;
      fullName: string;
      segment: CustomerSegment;
      priceListId?: string;
      email?: string;
      phone?: string;
      creditLimit?: number;
      creditTermDays?: number;
      gracePeriodDays?: number;
      authorizedPickups?: Array<{ documentNumber: string; fullName: string }>;
      deliveryAddresses?: Array<{ label: string; address: string; zone?: string }>;
    },
    ipAddress?: string,
  ): Promise<Result<Record<string, unknown>, DomainError>> {
    const taxId = input.taxId.trim().toUpperCase();
    const exists = await this.prisma.customer.findUnique({ where: { taxId } });
    if (exists) {
      return err(
        domainError('CONFLICT', `Ya existe un cliente con identificación ${taxId}.`, 409),
      );
    }

    const customer = await this.prisma.customer.create({
      data: {
        taxId,
        fullName: input.fullName.trim(),
        segment: input.segment,
        priceListId: input.priceListId ?? null,
        email: input.email?.trim().toLowerCase() ?? null,
        phone: input.phone?.trim() ?? null,
        creditLimit: new Decimal(input.creditLimit ?? 0).toFixed(4),
        creditTermDays: input.creditTermDays ?? 0,
        gracePeriodDays: input.gracePeriodDays ?? 5,
        authorizedPickups: input.authorizedPickups
          ? (input.authorizedPickups as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
        deliveryAddresses: input.deliveryAddresses
          ? (input.deliveryAddresses as unknown as Prisma.InputJsonValue)
          : Prisma.JsonNull,
      },
    });

    await this.auditLogger.log({
      userId: actor.userId,
      branchId: actor.branchId,
      ipAddress,
      module: 'SALES_POS',
      action: 'CUSTOMER_CREATED',
      entityName: 'Customer',
      entityId: customer.id,
      afterData: {
        taxId: customer.taxId,
        segment: customer.segment,
        creditLimit: customer.creditLimit.toString(),
      },
    });

    return ok(customer as unknown as Record<string, unknown>);
  }

  async searchCustomers(query: string) {
    const q = query.trim();
    return this.prisma.customer.findMany({
      where: {
        isActive: true,
        ...(q
          ? {
              OR: [
                { taxId: { contains: q, mode: 'insensitive' } },
                { fullName: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: { priceList: { select: { id: true, code: true, name: true } } },
      orderBy: { fullName: 'asc' },
      take: 30,
    });
  }

  /**
   * Evalúa en tiempo real cupo disponible y facturas vencidas por encima de los días de gracia (RF-12, RF-23).
   */
  async evaluateCreditStatus(
    customerId: string,
  ): Promise<Result<CustomerCreditStatus, DomainError>> {
    const customer = await this.prisma.customer.findUnique({
      where: { id: customerId },
    });
    if (!customer || !customer.isActive) {
      return err(domainError('NOT_FOUND', 'Cliente no encontrado o inactivo.', 404));
    }

    const graceCutoff = new Date();
    graceCutoff.setDate(graceCutoff.getDate() - customer.gracePeriodDays);

    const overdueReceivables = await this.prisma.accountReceivable.findMany({
      where: {
        customerId: customer.id,
        status: { in: ['PENDIENTE', 'PARCIAL', 'VENCIDA'] },
        balanceAmount: { gt: 0 },
        dueDate: { lt: graceCutoff },
      },
    });

    const overdueAmount = overdueReceivables.reduce(
      (acc, r) => acc.plus(new Decimal(r.balanceAmount.toString())),
      new Decimal(0),
    );
    const hasOverdue = overdueReceivables.length > 0;

    // Sincronizar bandera de bloqueo automático por mora si detecta facturas vencidas
    const effectiveBlocked = customer.isBlockedForOverdue || hasOverdue;
    if (hasOverdue && !customer.isBlockedForOverdue) {
      await this.prisma.customer.update({
        where: { id: customer.id },
        data: { isBlockedForOverdue: true },
      });
    }

    const creditLimit = new Decimal(customer.creditLimit.toString());
    const creditUsed = new Decimal(customer.creditUsed.toString());
    const creditAvailable = Decimal.max(0, creditLimit.minus(creditUsed));

    return ok({
      customerId: customer.id,
      taxId: customer.taxId,
      fullName: customer.fullName,
      segment: customer.segment,
      creditLimit: creditLimit.toFixed(4),
      creditUsed: creditUsed.toFixed(4),
      creditAvailable: creditAvailable.toFixed(4),
      advanceBalance: new Decimal(customer.advanceBalance.toString()).toFixed(4),
      isBlockedForOverdue: effectiveBlocked,
      overdueInvoicesCount: overdueReceivables.length,
      overdueAmount: overdueAmount.toFixed(4),
    });
  }

  /**
   * Resuelve el precio aplicable según lista asignada al cliente, escala por volumen y UM solicitada (RF-12).
   */
  async resolveEffectivePrice(params: {
    customerPriceListId: string | null;
    productId: string;
    baseSalePrice: Decimal;
    factorToBase: Decimal;
    uomOverridePrice: Decimal | null;
    quantityInBase: Decimal;
  }): Promise<ResolvedPriceInfo> {
    if (params.customerPriceListId) {
      const tiers = await this.prisma.priceListItem.findMany({
        where: {
          priceListId: params.customerPriceListId,
          productId: params.productId,
          minQuantity: { lte: params.quantityInBase.toFixed(4) },
        },
        orderBy: { minQuantity: 'desc' },
        take: 1,
      });

      if (tiers[0]) {
        const basePrice = new Decimal(tiers[0].unitPrice.toString());
        return {
          productId: params.productId,
          unitPriceInBase: basePrice,
          unitPriceInRequestedUom: basePrice.times(params.factorToBase),
          maxDiscountPct: new Decimal(tiers[0].maxDiscountPct.toString()),
          source: 'PRICE_LIST',
        };
      }
    }

    if (params.uomOverridePrice !== null) {
      return {
        productId: params.productId,
        unitPriceInRequestedUom: params.uomOverridePrice,
        unitPriceInBase: params.uomOverridePrice.dividedBy(params.factorToBase),
        maxDiscountPct: new Decimal(0),
        source: 'UOM_OVERRIDE',
      };
    }

    return {
      productId: params.productId,
      unitPriceInBase: params.baseSalePrice,
      unitPriceInRequestedUom: params.baseSalePrice.times(params.factorToBase),
      maxDiscountPct: new Decimal(0),
      source: 'BASE_PRICE',
    };
  }
}