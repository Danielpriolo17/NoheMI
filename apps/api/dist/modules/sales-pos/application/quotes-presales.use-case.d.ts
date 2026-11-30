import { AuditLoggerPort } from '../../../shared/application/ports';
import { DomainError } from '../../../shared/domain/domain-error';
import { Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { AuthenticatedUser } from '../../security/domain/auth.types';
import { CustomerPricingUseCase } from './customer-pricing.use-case';
export interface QuoteLineInput {
    productId: string;
    warehouseId: string;
    uomCode: string;
    quantity: number;
    discountPercent?: number;
}
export interface StoredQuoteLine {
    productId: string;
    sku: string;
    productName: string;
    warehouseId: string;
    uomCode: string;
    factorToBase: string;
    quantity: string;
    quantityInBase: string;
    unitPrice: string;
    discountPercent: string;
    taxRate: string;
    lineTotal: string;
}
export declare class QuotesPresalesUseCase {
    private readonly prisma;
    private readonly pricing;
    private readonly auditLogger;
    constructor(prisma: PrismaService, pricing: CustomerPricingUseCase, auditLogger: AuditLoggerPort);
    createQuoteOrPresale(actor: AuthenticatedUser, input: {
        customerId: string;
        projectName?: string;
        validDays: number;
        mode: 'COTIZACION' | 'PREVENTA';
        items: QuoteLineInput[];
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    loadForPosCheckout(quoteNumber: string): Promise<Result<Record<string, unknown>, DomainError>>;
    private liquidateLines;
}
