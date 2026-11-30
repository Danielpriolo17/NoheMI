import { CustomerSegment, Prisma } from '@prisma/client';
import { AuditLoggerPort } from '../../../shared/application/ports';
import { Decimal } from '../../../shared/domain/decimal';
import { DomainError } from '../../../shared/domain/domain-error';
import { Result } from '../../../shared/domain/result';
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
export declare class CustomerPricingUseCase {
    private readonly prisma;
    private readonly auditLogger;
    constructor(prisma: PrismaService, auditLogger: AuditLoggerPort);
    createPriceList(actor: AuthenticatedUser, input: {
        code: string;
        name: string;
        segment: CustomerSegment;
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    upsertPriceListItem(actor: AuthenticatedUser, input: {
        priceListId: string;
        productId: string;
        minQuantity: number;
        unitPrice: number;
        maxDiscountPct: number;
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    listPriceLists(): Promise<({
        _count: {
            items: number;
            customers: number;
        };
    } & {
        id: string;
        isActive: boolean;
        name: string;
        code: string;
        segment: import("@prisma/client").$Enums.CustomerSegment;
    })[]>;
    createCustomer(actor: AuthenticatedUser, input: {
        taxId: string;
        fullName: string;
        segment: CustomerSegment;
        priceListId?: string;
        email?: string;
        phone?: string;
        creditLimit?: number;
        creditTermDays?: number;
        gracePeriodDays?: number;
        authorizedPickups?: Array<{
            documentNumber: string;
            fullName: string;
        }>;
        deliveryAddresses?: Array<{
            label: string;
            address: string;
            zone?: string;
        }>;
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    searchCustomers(query: string): Promise<({
        priceList: {
            id: string;
            name: string;
            code: string;
        } | null;
    } & {
        id: string;
        isActive: boolean;
        createdAt: Date;
        updatedAt: Date;
        phone: string | null;
        email: string | null;
        fullName: string;
        taxId: string;
        segment: import("@prisma/client").$Enums.CustomerSegment;
        priceListId: string | null;
        creditLimit: Prisma.Decimal;
        creditUsed: Prisma.Decimal;
        creditTermDays: number;
        gracePeriodDays: number;
        isBlockedForOverdue: boolean;
        authorizedPickups: Prisma.JsonValue | null;
        deliveryAddresses: Prisma.JsonValue | null;
        advanceBalance: Prisma.Decimal;
    })[]>;
    evaluateCreditStatus(customerId: string): Promise<Result<CustomerCreditStatus, DomainError>>;
    resolveEffectivePrice(params: {
        customerPriceListId: string | null;
        productId: string;
        baseSalePrice: Decimal;
        factorToBase: Decimal;
        uomOverridePrice: Decimal | null;
        quantityInBase: Decimal;
    }): Promise<ResolvedPriceInfo>;
}
