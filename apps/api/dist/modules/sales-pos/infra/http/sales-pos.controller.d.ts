import { Request } from 'express';
import { AuthenticatedUser } from '../../../security/domain/auth.types';
import { CustomerCreditStatus, CustomerPricingUseCase } from '../../application/customer-pricing.use-case';
import { PosInvoicingUseCase } from '../../application/pos-invoicing.use-case';
import { QuotesPresalesUseCase } from '../../application/quotes-presales.use-case';
import { CreateCustomerDto, CreatePosInvoiceDto, CreatePriceListDto, CreateQuoteOrPresaleDto, LogCartItemRemovalDto, UpsertPriceListItemDto } from './dto/sales-pos.dto';
export declare class SalesPosController {
    private readonly customerPricing;
    private readonly quotesPresales;
    private readonly posInvoicing;
    constructor(customerPricing: CustomerPricingUseCase, quotesPresales: QuotesPresalesUseCase, posInvoicing: PosInvoicingUseCase);
    createPriceList(actor: AuthenticatedUser, dto: CreatePriceListDto, req: Request): Promise<Record<string, unknown>>;
    upsertPriceListItem(actor: AuthenticatedUser, priceListId: string, dto: UpsertPriceListItemDto, req: Request): Promise<Record<string, unknown>>;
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
    createCustomer(actor: AuthenticatedUser, dto: CreateCustomerDto, req: Request): Promise<Record<string, unknown>>;
    searchCustomers(query?: string): Promise<({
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
        creditLimit: import("@prisma/client/runtime/client").Decimal;
        creditUsed: import("@prisma/client/runtime/client").Decimal;
        creditTermDays: number;
        gracePeriodDays: number;
        isBlockedForOverdue: boolean;
        authorizedPickups: import("@prisma/client/runtime/client").JsonValue | null;
        deliveryAddresses: import("@prisma/client/runtime/client").JsonValue | null;
        advanceBalance: import("@prisma/client/runtime/client").Decimal;
    })[]>;
    getCreditStatus(customerId: string): Promise<CustomerCreditStatus>;
    createQuoteOrPresale(actor: AuthenticatedUser, dto: CreateQuoteOrPresaleDto, req: Request): Promise<Record<string, unknown>>;
    loadQuoteForPos(quoteNumber: string): Promise<Record<string, unknown>>;
    createInvoice(actor: AuthenticatedUser, dto: CreatePosInvoiceDto, req: Request): Promise<Record<string, unknown>>;
    getInvoice(invoiceId: string): Promise<Record<string, unknown>>;
    logCartRemoval(actor: AuthenticatedUser, dto: LogCartItemRemovalDto, req: Request): Promise<Record<string, unknown>>;
}
