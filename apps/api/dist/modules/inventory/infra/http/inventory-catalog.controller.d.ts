import { Request } from 'express';
import { AuthenticatedUser } from '../../../security/domain/auth.types';
import { CatalogUseCase } from '../../application/catalog.use-case';
import { KitUseCase } from '../../application/kit.use-case';
import { UomShrinkageUseCase } from '../../application/uom-shrinkage.use-case';
import { AssignProductLocationDto, ConfigureKitDto, ConvertUomDto, CreateBrandDto, CreateCategoryDto, CreateProductDto, LinkProductRelationDto, RegisterCuttingShrinkageDto } from './dto/inventory-catalog.dto';
export declare class InventoryCatalogController {
    private readonly catalogUseCase;
    private readonly uomShrinkageUseCase;
    private readonly kitUseCase;
    constructor(catalogUseCase: CatalogUseCase, uomShrinkageUseCase: UomShrinkageUseCase, kitUseCase: KitUseCase);
    createCategory(actor: AuthenticatedUser, dto: CreateCategoryDto, req: Request): Promise<Record<string, unknown>>;
    listCategories(): Promise<{
        id: string;
        createdAt: Date;
        name: string;
        code: string;
        parentId: string | null;
        maxShrinkagePercent: import("@prisma/client/runtime/client").Decimal;
        minMarginPercent: import("@prisma/client/runtime/client").Decimal;
    }[]>;
    createBrand(actor: AuthenticatedUser, dto: CreateBrandDto, req: Request): Promise<{
        id: string;
        name: string;
    }>;
    listUoms(): Promise<{
        id: string;
        name: string;
        code: string;
        allowDecimals: boolean;
    }[]>;
    createProduct(actor: AuthenticatedUser, dto: CreateProductDto, req: Request): Promise<Record<string, unknown>>;
    fastSearch(query?: string, warehouseId?: string, limitRaw?: string): Promise<import("../../application/catalog.use-case").FastSearchRow[]>;
    getProduct(productId: string): Promise<{
        taxRule: {
            isActive: boolean;
            id: string;
            createdAt: Date;
            name: string;
            code: string;
            taxType: string;
            ratePercent: import("@prisma/client/runtime/client").Decimal;
            minBaseAmount: import("@prisma/client/runtime/client").Decimal;
            isRetention: boolean;
        };
        category: {
            id: string;
            createdAt: Date;
            name: string;
            code: string;
            parentId: string | null;
            maxShrinkagePercent: import("@prisma/client/runtime/client").Decimal;
            minMarginPercent: import("@prisma/client/runtime/client").Decimal;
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
            averageCost: import("@prisma/client/runtime/client").Decimal;
            id: string;
            updatedAt: Date;
            warehouseId: string;
            productId: string;
            physicalQty: import("@prisma/client/runtime/client").Decimal;
            availableQty: import("@prisma/client/runtime/client").Decimal;
            custodyQty: import("@prisma/client/runtime/client").Decimal;
            inTransitQty: import("@prisma/client/runtime/client").Decimal;
            minStock: import("@prisma/client/runtime/client").Decimal;
            maxStock: import("@prisma/client/runtime/client").Decimal;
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
                factorToBase: import("@prisma/client/runtime/client").Decimal;
                isPurchaseUnit: boolean;
                isSaleUnit: boolean;
                overridePrice: import("@prisma/client/runtime/client").Decimal | null;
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
            factorToBase: import("@prisma/client/runtime/client").Decimal;
            isPurchaseUnit: boolean;
            isSaleUnit: boolean;
            overridePrice: import("@prisma/client/runtime/client").Decimal | null;
            uomId: string;
        })[];
        kitComponents: ({
            component: {
                id: string;
                name: string;
                sku: string;
                baseSalePrice: import("@prisma/client/runtime/client").Decimal;
            };
        } & {
            id: string;
            kitProductId: string;
            componentId: string;
            quantityInBase: import("@prisma/client/runtime/client").Decimal;
            priceWeightRatio: import("@prisma/client/runtime/client").Decimal;
        })[];
        substitutes: ({
            target: {
                id: string;
                name: string;
                sku: string;
                baseSalePrice: import("@prisma/client/runtime/client").Decimal;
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
        minMarginPercent: import("@prisma/client/runtime/client").Decimal | null;
        sku: string;
        manufacturerRef: string | null;
        categoryId: string;
        brandId: string | null;
        baseUomId: string;
        taxRuleId: string;
        specs: import("@prisma/client/runtime/client").JsonValue | null;
        weightKg: import("@prisma/client/runtime/client").Decimal;
        volumeM3: import("@prisma/client/runtime/client").Decimal;
        baseSalePrice: import("@prisma/client/runtime/client").Decimal;
        isKit: boolean;
        requiresSerial: boolean;
        isCuttable: boolean;
        isWeighable: boolean;
    }>;
    linkRelation(actor: AuthenticatedUser, productId: string, dto: LinkProductRelationDto, req: Request): Promise<Record<string, unknown>>;
    assignLocation(actor: AuthenticatedUser, productId: string, dto: AssignProductLocationDto, req: Request): Promise<Record<string, unknown>>;
    convertUom(productId: string, dto: ConvertUomDto): Promise<import("../../application/uom-shrinkage.use-case").ConversionPreviewOutput>;
    registerShrinkage(actor: AuthenticatedUser, dto: RegisterCuttingShrinkageDto, req: Request): Promise<Record<string, unknown>>;
    configureKit(actor: AuthenticatedUser, kitProductId: string, dto: ConfigureKitDto, req: Request): Promise<Record<string, unknown>>;
    getKitAvailability(kitProductId: string, warehouseId: string): Promise<Record<string, unknown>>;
}
