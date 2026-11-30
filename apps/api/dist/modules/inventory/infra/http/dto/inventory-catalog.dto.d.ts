export declare class CreateCategoryDto {
    code: string;
    name: string;
    parentId?: string;
    maxShrinkagePercent: number;
    minMarginPercent: number;
}
export declare class CreateBrandDto {
    name: string;
}
declare class ProductBarcodeItemDto {
    barcode: string;
    isPrimary?: boolean;
}
declare class ProductUnitConversionItemDto {
    uomCode: string;
    factorToBase: number;
    isPurchaseUnit?: boolean;
    isSaleUnit?: boolean;
    overridePrice?: number;
    barcode?: string;
}
export declare class CreateProductDto {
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
    barcodes?: ProductBarcodeItemDto[];
    unitConversions?: ProductUnitConversionItemDto[];
}
export declare class LinkProductRelationDto {
    targetProductId: string;
    relationType: 'SUBSTITUTE' | 'COMPLEMENTARY';
}
export declare class AssignProductLocationDto {
    locationId: string;
    isPrimary: boolean;
}
export declare class ConvertUomDto {
    warehouseId?: string;
    uomCode: string;
    quantity: number;
}
export declare class RegisterCuttingShrinkageDto {
    productId: string;
    warehouseId: string;
    shrinkageQtyInBase: number;
    notes: string;
}
declare class KitComponentItemDto {
    componentId: string;
    quantityInBase: number;
    priceWeightRatio: number;
}
export declare class ConfigureKitDto {
    components: KitComponentItemDto[];
}
export {};
