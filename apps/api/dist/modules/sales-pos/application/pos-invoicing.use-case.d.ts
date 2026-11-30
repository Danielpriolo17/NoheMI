import { InvoiceDeliveryMode, PaymentMethod } from '@prisma/client';
import { AuditLoggerPort, UnitOfWorkPort } from '../../../shared/application/ports';
import { DomainError } from '../../../shared/domain/domain-error';
import { Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { RedisService } from '../../../shared/infra/redis.service';
import { InventoryLedgerService } from '../../inventory/application/inventory-ledger.service';
import { KitUseCase } from '../../inventory/application/kit.use-case';
import { FiscalSequenceService } from '../../security/application/fiscal-sequence.service';
import { SupervisorOverrideUseCase } from '../../security/application/supervisor-override.use-case';
import { AuthenticatedUser } from '../../security/domain/auth.types';
import { CustomerPricingUseCase } from './customer-pricing.use-case';
export interface PosInvoiceItemInput {
    productId: string;
    warehouseId?: string;
    uomCode: string;
    quantity: number;
    discountPercent?: number;
    serialNumbers?: string[];
}
export interface PosPaymentInput {
    method: PaymentMethod;
    amount: number;
    bankName?: string;
    referenceNumber?: string;
}
export interface CreatePosInvoiceInput {
    idempotencyKey: string;
    terminalId: string;
    customerId: string;
    sellerId?: string;
    quoteId?: string;
    deliveryMode: InvoiceDeliveryMode;
    isContingency?: boolean;
    deliveryAddress?: string;
    deliveryZone?: string;
    freightFee?: number;
    discountOverrideToken?: string;
    creditOverrideToken?: string;
    overrideReferenceId?: string;
    items: PosInvoiceItemInput[];
    payments: PosPaymentInput[];
}
export declare class PosInvoicingUseCase {
    private readonly prisma;
    private readonly redis;
    private readonly ledger;
    private readonly kitUseCase;
    private readonly fiscalSequence;
    private readonly overrideUseCase;
    private readonly customerPricing;
    private readonly uow;
    private readonly auditLogger;
    private static readonly CART_REMOVAL_ALERT_THRESHOLD;
    constructor(prisma: PrismaService, redis: RedisService, ledger: InventoryLedgerService, kitUseCase: KitUseCase, fiscalSequence: FiscalSequenceService, overrideUseCase: SupervisorOverrideUseCase, customerPricing: CustomerPricingUseCase, uow: UnitOfWorkPort, auditLogger: AuditLoggerPort);
    createInvoice(actor: AuthenticatedUser, input: CreatePosInvoiceInput, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    logCartItemRemoval(actor: AuthenticatedUser, input: {
        terminalId: string;
        cashShiftId: string;
        productId: string;
        sku: string;
        quantity: number;
        unitPrice: number;
        reason?: string;
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    getInvoiceDetail(invoiceId: string): Promise<Result<Record<string, unknown>, DomainError>>;
    private serializeInvoice;
}
