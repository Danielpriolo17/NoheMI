import { Prisma } from '@prisma/client';
import { AuditLoggerPort } from '../../../shared/application/ports';
import { DomainError } from '../../../shared/domain/domain-error';
import { Result } from '../../../shared/domain/result';
import { PrismaService } from '../../../shared/infra/prisma.service';
import { AuthenticatedUser } from '../../security/domain/auth.types';
export interface CreateProductInput {
    sku: string;
    manufacturerRef?: string;
    name: string;
    description?: string;
    categoryId: string;
    brandId?: string;
    baseUomCode: string;
    taxRuleCode: string;
    specs?: Record<string, unknown>;
    weightKg?: number;
    volumeM3?: number;
    baseSalePrice: number;
    minMarginPercent?: number;
    isKit?: boolean;
    requiresSerial?: boolean;
    isCuttable?: boolean;
    isWeighable?: boolean;
    barcodes?: Array<{
        barcode: string;
        isPrimary?: boolean;
    }>;
    unitConversions?: Array<{
        uomCode: string;
        factorToBase: number;
        isPurchaseUnit?: boolean;
        isSaleUnit?: boolean;
        overridePrice?: number;
        barcode?: string;
    }>;
}
export interface FastSearchRow {
    id: string;
    sku: string;
    manufacturerRef: string | null;
    name: string;
    baseSalePrice: string;
    isKit: boolean;
    requiresSerial: boolean;
    isCuttable: boolean;
    isWeighable: boolean;
    baseUomCode: string;
    taxRatePercent: string;
    matchedBarcode: string | null;
    availableQty: string;
    custodyQty: string;
    averageCost: string;
    salesBlocked: boolean;
}
export declare class CatalogUseCase {
    private readonly prisma;
    private readonly auditLogger;
    constructor(prisma: PrismaService, auditLogger: AuditLoggerPort);
    createCategory(actor: AuthenticatedUser, input: {
        code: string;
        name: string;
        parentId?: string;
        maxShrinkagePercent: number;
        minMarginPercent: number;
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    listCategories(): Promise<{
        id: string;
        createdAt: Date;
        name: string;
        code: string;
        parentId: string | null;
        maxShrinkagePercent: Prisma.Decimal;
        minMarginPercent: Prisma.Decimal;
    }[]>;
    createBrand(actor: AuthenticatedUser, name: string, ipAddress?: string): Promise<Result<never, DomainError> | Result<{
        id: string;
        name: string;
    }, never>>;
    listUnitsOfMeasure(): Promise<{
        id: string;
        name: string;
        code: string;
        allowDecimals: boolean;
    }[]>;
    createProduct(actor: AuthenticatedUser, input: CreateProductInput, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    linkRelation(actor: AuthenticatedUser, input: {
        sourceProductId: string;
        targetProductId: string;
        relationType: 'SUBSTITUTE' | 'COMPLEMENTARY';
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    assignLocation(actor: AuthenticatedUser, input: {
        productId: string;
        locationId: string;
        isPrimary: boolean;
    }, ipAddress?: string): Promise<Result<Record<string, unknown>, DomainError>>;
    fastSearch(params: {
        query: string;
        warehouseId?: string;
        limit?: number;
    }): Promise<FastSearchRow[]>;
    getProductDetail(productId: string): Promise<Result<never, DomainError> | Result<{
        taxRule: {
            isActive: boolean;
            id: string;
            createdAt: Date;
            name: string;
            code: string;
            taxType: string;
            ratePercent: Prisma.Decimal;
            minBaseAmount: Prisma.Decimal;
            isRetention: boolean;
        };
        category: {
            id: string;
            createdAt: Date;
            name: string;
            code: string;
            parentId: string | null;
            maxShrinkagePercent: Prisma.Decimal;
            minMarginPercent: Prisma.Decimal;
        };
        brand: {
            id: string;
            name: string;
        } | null;
        locations: ({
            location: {
                warehouse: {
                    id: string;
                    name: string;
                    code: string;
                };
            } & {
                isActive: boolean;
                id: string;
                warehouseId: string;
                zone: string;
                aisle: string;
                rack: string;
                level: string;
                barcode: string;
            };
        } & {
            productId: string;
            isPrimary: boolean;
            locationId: string;
        })[];
        inventoryBalances: ({
            warehouse: {
                id: string;
                name: string;
                code: string;
            };
        } & {
            averageCost: Prisma.Decimal;
            id: string;
            updatedAt: Date;
            warehouseId: string;
            productId: string;
            physicalQty: Prisma.Decimal;
            availableQty: Prisma.Decimal;
            custodyQty: Prisma.Decimal;
            inTransitQty: Prisma.Decimal;
            minStock: Prisma.Decimal;
            maxStock: Prisma.Decimal;
            salesBlocked: boolean;
        })[];
        baseUom: {
            id: string;
            name: string;
            code: string;
            allowDecimals: boolean;
        };
        barcodes: ({
            unitConversion: ({
                uom: {
                    id: string;
                    name: string;
                    code: string;
                    allowDecimals: boolean;
                };
            } & {
                id: string;
                productId: string;
                factorToBase: Prisma.Decimal;
                isPurchaseUnit: boolean;
                isSaleUnit: boolean;
                overridePrice: Prisma.Decimal | null;
                uomId: string;
            }) | null;
        } & {
            id: string;
            barcode: string;
            productId: string;
            unitConversionId: string | null;
            isPrimary: boolean;
        })[];
        unitConversions: ({
            uom: {
                id: string;
                name: string;
                code: string;
                allowDecimals: boolean;
            };
        } & {
            id: string;
            productId: string;
            factorToBase: Prisma.Decimal;
            isPurchaseUnit: boolean;
            isSaleUnit: boolean;
            overridePrice: Prisma.Decimal | null;
            uomId: string;
        })[];
        kitComponents: ({
            component: {
                id: string;
                name: string;
                sku: string;
                baseSalePrice: Prisma.Decimal;
            };
        } & {
            id: string;
            kitProductId: string;
            componentId: string;
            quantityInBase: Prisma.Decimal;
            priceWeightRatio: Prisma.Decimal;
        })[];
        substitutes: ({
            target: {
                id: string;
                name: string;
                sku: string;
                baseSalePrice: Prisma.Decimal;
            };
        } & {
            sourceProductId: string;
            targetProductId: string;
            relationType: string;
        })[];
    } & {
        isActive: boolean;
        id: string;
        createdAt: Date;
        updatedAt: Date;
        name: string;
        description: string | null;
        minMarginPercent: Prisma.Decimal | null;
        sku: string;
        manufacturerRef: string | null;
        categoryId: string;
        brandId: string | null;
        baseUomId: string;
        taxRuleId: string;
        specs: Prisma.JsonValue | null;
        weightKg: Prisma.Decimal;
        volumeM3: Prisma.Decimal;
        baseSalePrice: Prisma.Decimal;
        isKit: boolean;
        requiresSerial: boolean;
        isCuttable: boolean;
        isWeighable: boolean;
    }, never>>;
}
