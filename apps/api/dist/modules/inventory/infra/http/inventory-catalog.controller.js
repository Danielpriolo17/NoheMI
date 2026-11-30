"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.InventoryCatalogController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const http_result_1 = require("../../../../shared/infra/http-result");
const security_decorators_1 = require("../../../security/infra/http/decorators/security.decorators");
const catalog_use_case_1 = require("../../application/catalog.use-case");
const kit_use_case_1 = require("../../application/kit.use-case");
const uom_shrinkage_use_case_1 = require("../../application/uom-shrinkage.use-case");
const inventory_catalog_dto_1 = require("./dto/inventory-catalog.dto");
let InventoryCatalogController = class InventoryCatalogController {
    catalogUseCase;
    uomShrinkageUseCase;
    kitUseCase;
    constructor(catalogUseCase, uomShrinkageUseCase, kitUseCase) {
        this.catalogUseCase = catalogUseCase;
        this.uomShrinkageUseCase = uomShrinkageUseCase;
        this.kitUseCase = kitUseCase;
    }
    async createCategory(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.catalogUseCase.createCategory(actor, dto, req.ip));
    }
    listCategories() {
        return this.catalogUseCase.listCategories();
    }
    async createBrand(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.catalogUseCase.createBrand(actor, dto.name, req.ip));
    }
    listUoms() {
        return this.catalogUseCase.listUnitsOfMeasure();
    }
    async createProduct(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.catalogUseCase.createProduct(actor, dto, req.ip));
    }
    fastSearch(query = '', warehouseId, limitRaw) {
        return this.catalogUseCase.fastSearch({
            query,
            warehouseId,
            limit: limitRaw ? Number(limitRaw) : 25,
        });
    }
    async getProduct(productId) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.catalogUseCase.getProductDetail(productId));
    }
    async linkRelation(actor, productId, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.catalogUseCase.linkRelation(actor, {
            sourceProductId: productId,
            targetProductId: dto.targetProductId,
            relationType: dto.relationType,
        }, req.ip));
    }
    async assignLocation(actor, productId, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.catalogUseCase.assignLocation(actor, {
            productId,
            locationId: dto.locationId,
            isPrimary: dto.isPrimary,
        }, req.ip));
    }
    async convertUom(productId, dto) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.uomShrinkageUseCase.convertToBase({
            productId,
            warehouseId: dto.warehouseId,
            uomCode: dto.uomCode,
            quantity: dto.quantity,
        }));
    }
    async registerShrinkage(actor, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.uomShrinkageUseCase.registerCuttingShrinkage(actor, dto, req.ip));
    }
    async configureKit(actor, kitProductId, dto, req) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.kitUseCase.configureKitComponents(actor, kitProductId, dto.components, req.ip));
    }
    async getKitAvailability(kitProductId, warehouseId) {
        return (0, http_result_1.unwrapOrThrowHttp)(await this.kitUseCase.getDynamicAvailability(kitProductId, warehouseId));
    }
};
exports.InventoryCatalogController = InventoryCatalogController;
__decorate([
    (0, common_1.Post)('categories'),
    (0, security_decorators_1.RequirePermission)('inventory.catalog', 'C'),
    (0, swagger_1.ApiOperation)({ summary: 'Crear categoría con tope de merma CB-05 y margen mínimo' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, inventory_catalog_dto_1.CreateCategoryDto, Object]),
    __metadata("design:returntype", Promise)
], InventoryCatalogController.prototype, "createCategory", null);
__decorate([
    (0, common_1.Get)('categories'),
    (0, security_decorators_1.RequirePermission)('inventory.catalog', 'L'),
    (0, swagger_1.ApiOperation)({ summary: 'Listar categorías del catálogo ferretero' }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], InventoryCatalogController.prototype, "listCategories", null);
__decorate([
    (0, common_1.Post)('brands'),
    (0, security_decorators_1.RequirePermission)('inventory.catalog', 'C'),
    (0, swagger_1.ApiOperation)({ summary: 'Crear marca de productos' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, inventory_catalog_dto_1.CreateBrandDto, Object]),
    __metadata("design:returntype", Promise)
], InventoryCatalogController.prototype, "createBrand", null);
__decorate([
    (0, common_1.Get)('uoms'),
    (0, security_decorators_1.RequirePermission)('inventory.catalog', 'L'),
    (0, swagger_1.ApiOperation)({ summary: 'Listar unidades de medida ferreteras (RF-06)' }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", void 0)
], InventoryCatalogController.prototype, "listUoms", null);
__decorate([
    (0, common_1.Post)('products'),
    (0, security_decorators_1.RequirePermission)('inventory.catalog', 'C'),
    (0, swagger_1.ApiOperation)({ summary: 'Crear SKU con códigos de barras y conversiones UM (RF-05, RF-06)' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, inventory_catalog_dto_1.CreateProductDto, Object]),
    __metadata("design:returntype", Promise)
], InventoryCatalogController.prototype, "createProduct", null);
__decorate([
    (0, common_1.Get)('products/search'),
    (0, security_decorators_1.RequirePermission)('inventory.catalog', 'L'),
    (0, swagger_1.ApiOperation)({
        summary: 'Búsqueda indexada de alto rendimiento <300ms por barcode, SKU, nombre o ref (RNF-01)',
    }),
    __param(0, (0, common_1.Query)('q')),
    __param(1, (0, common_1.Query)('warehouseId')),
    __param(2, (0, common_1.Query)('limit')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, String]),
    __metadata("design:returntype", void 0)
], InventoryCatalogController.prototype, "fastSearch", null);
__decorate([
    (0, common_1.Get)('products/:productId'),
    (0, security_decorators_1.RequirePermission)('inventory.catalog', 'L'),
    (0, swagger_1.ApiOperation)({ summary: 'Ficha técnica completa del SKU (costos enmascarados según RBAC)' }),
    __param(0, (0, common_1.Param)('productId', common_1.ParseUUIDPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], InventoryCatalogController.prototype, "getProduct", null);
__decorate([
    (0, common_1.Post)('products/:productId/relations'),
    (0, security_decorators_1.RequirePermission)('inventory.catalog', 'E'),
    (0, swagger_1.ApiOperation)({ summary: 'Vincular producto sustituto o complementario (RF-05)' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('productId', common_1.ParseUUIDPipe)),
    __param(2, (0, common_1.Body)()),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, inventory_catalog_dto_1.LinkProductRelationDto, Object]),
    __metadata("design:returntype", Promise)
], InventoryCatalogController.prototype, "linkRelation", null);
__decorate([
    (0, common_1.Post)('products/:productId/locations'),
    (0, security_decorators_1.RequirePermission)('inventory.catalog', 'E'),
    (0, swagger_1.ApiOperation)({ summary: 'Asignar ubicación física primaria o secundaria a un SKU (RF-02, RF-05)' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('productId', common_1.ParseUUIDPipe)),
    __param(2, (0, common_1.Body)()),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, inventory_catalog_dto_1.AssignProductLocationDto, Object]),
    __metadata("design:returntype", Promise)
], InventoryCatalogController.prototype, "assignLocation", null);
__decorate([
    (0, common_1.Post)('products/:productId/convert-uom'),
    (0, security_decorators_1.RequirePermission)('inventory.catalog', 'L'),
    (0, swagger_1.ApiOperation)({ summary: 'Calcular conversión exacta a unidad base y empaques equivalentes (RF-06)' }),
    __param(0, (0, common_1.Param)('productId', common_1.ParseUUIDPipe)),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, inventory_catalog_dto_1.ConvertUomDto]),
    __metadata("design:returntype", Promise)
], InventoryCatalogController.prototype, "convertUom", null);
__decorate([
    (0, common_1.Post)('cutting-shrinkage'),
    (0, security_decorators_1.RequirePermission)('inventory.adjustments', 'C'),
    (0, swagger_1.ApiOperation)({
        summary: 'Registrar merma técnica por corte con validación de umbral mensual y alerta antifraude (CB-05)',
    }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Body)()),
    __param(2, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, inventory_catalog_dto_1.RegisterCuttingShrinkageDto, Object]),
    __metadata("design:returntype", Promise)
], InventoryCatalogController.prototype, "registerShrinkage", null);
__decorate([
    (0, common_1.Put)('kits/:kitProductId/components'),
    (0, security_decorators_1.RequirePermission)('inventory.catalog', 'E'),
    (0, swagger_1.ApiOperation)({ summary: 'Configurar componentes y ratios de prorrateo de un Kit/Combo (RF-07)' }),
    __param(0, (0, security_decorators_1.CurrentUser)()),
    __param(1, (0, common_1.Param)('kitProductId', common_1.ParseUUIDPipe)),
    __param(2, (0, common_1.Body)()),
    __param(3, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, inventory_catalog_dto_1.ConfigureKitDto, Object]),
    __metadata("design:returntype", Promise)
], InventoryCatalogController.prototype, "configureKit", null);
__decorate([
    (0, common_1.Get)('kits/:kitProductId/availability'),
    (0, security_decorators_1.RequirePermission)('inventory.catalog', 'L'),
    (0, swagger_1.ApiOperation)({ summary: 'Consultar disponibilidad dinámica del kit según el componente más escaso (RF-07)' }),
    __param(0, (0, common_1.Param)('kitProductId', common_1.ParseUUIDPipe)),
    __param(1, (0, common_1.Query)('warehouseId', common_1.ParseUUIDPipe)),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String, String]),
    __metadata("design:returntype", Promise)
], InventoryCatalogController.prototype, "getKitAvailability", null);
exports.InventoryCatalogController = InventoryCatalogController = __decorate([
    (0, swagger_1.ApiTags)('Módulo 2 — Catálogo, UM, Merma por Corte y Kits'),
    (0, swagger_1.ApiBearerAuth)(),
    (0, common_1.Controller)('inventory'),
    __metadata("design:paramtypes", [catalog_use_case_1.CatalogUseCase,
        uom_shrinkage_use_case_1.UomShrinkageUseCase,
        kit_use_case_1.KitUseCase])
], InventoryCatalogController);
//# sourceMappingURL=inventory-catalog.controller.js.map