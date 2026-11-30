import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { unwrapOrThrowHttp } from '../../../../shared/infra/http-result';
import { AuthenticatedUser } from '../../../security/domain/auth.types';
import {
  CurrentUser,
  RequirePermission,
} from '../../../security/infra/http/decorators/security.decorators';
import { CatalogUseCase } from '../../application/catalog.use-case';
import { KitUseCase } from '../../application/kit.use-case';
import { UomShrinkageUseCase } from '../../application/uom-shrinkage.use-case';
import {
  AssignProductLocationDto,
  ConfigureKitDto,
  ConvertUomDto,
  CreateBrandDto,
  CreateCategoryDto,
  CreateProductDto,
  LinkProductRelationDto,
  RegisterCuttingShrinkageDto,
} from './dto/inventory-catalog.dto';

@ApiTags('Módulo 2 — Catálogo, UM, Merma por Corte y Kits')
@ApiBearerAuth()
@Controller('inventory')
export class InventoryCatalogController {
  constructor(
    private readonly catalogUseCase: CatalogUseCase,
    private readonly uomShrinkageUseCase: UomShrinkageUseCase,
    private readonly kitUseCase: KitUseCase,
  ) {}

  // --- Categorías, Marcas y UM ---

  @Post('categories')
  @RequirePermission('inventory.catalog', 'C')
  @ApiOperation({ summary: 'Crear categoría con tope de merma CB-05 y margen mínimo' })
  async createCategory(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateCategoryDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.catalogUseCase.createCategory(actor, dto, req.ip),
    );
  }

  @Get('categories')
  @RequirePermission('inventory.catalog', 'L')
  @ApiOperation({ summary: 'Listar categorías del catálogo ferretero' })
  listCategories() {
    return this.catalogUseCase.listCategories();
  }

  @Post('brands')
  @RequirePermission('inventory.catalog', 'C')
  @ApiOperation({ summary: 'Crear marca de productos' })
  async createBrand(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateBrandDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.catalogUseCase.createBrand(actor, dto.name, req.ip),
    );
  }

  @Get('uoms')
  @RequirePermission('inventory.catalog', 'L')
  @ApiOperation({ summary: 'Listar unidades de medida ferreteras (RF-06)' })
  listUoms() {
    return this.catalogUseCase.listUnitsOfMeasure();
  }

  // --- RF-05: Maestro de Productos y Búsqueda <300ms ---

  @Post('products')
  @RequirePermission('inventory.catalog', 'C')
  @ApiOperation({ summary: 'Crear SKU con códigos de barras y conversiones UM (RF-05, RF-06)' })
  async createProduct(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: CreateProductDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.catalogUseCase.createProduct(actor, dto, req.ip),
    );
  }

  @Get('products/search')
  @RequirePermission('inventory.catalog', 'L')
  @ApiOperation({
    summary: 'Búsqueda indexada de alto rendimiento <300ms por barcode, SKU, nombre o ref (RNF-01)',
  })
  fastSearch(
    @Query('q') query = '',
    @Query('warehouseId') warehouseId?: string,
    @Query('limit') limitRaw?: string,
  ) {
    return this.catalogUseCase.fastSearch({
      query,
      warehouseId,
      limit: limitRaw ? Number(limitRaw) : 25,
    });
  }

  @Get('products/:productId')
  @RequirePermission('inventory.catalog', 'L')
  @ApiOperation({ summary: 'Ficha técnica completa del SKU (costos enmascarados según RBAC)' })
  async getProduct(@Param('productId', ParseUUIDPipe) productId: string) {
    return unwrapOrThrowHttp(await this.catalogUseCase.getProductDetail(productId));
  }

  @Post('products/:productId/relations')
  @RequirePermission('inventory.catalog', 'E')
  @ApiOperation({ summary: 'Vincular producto sustituto o complementario (RF-05)' })
  async linkRelation(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: LinkProductRelationDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.catalogUseCase.linkRelation(
        actor,
        {
          sourceProductId: productId,
          targetProductId: dto.targetProductId,
          relationType: dto.relationType,
        },
        req.ip,
      ),
    );
  }

  @Post('products/:productId/locations')
  @RequirePermission('inventory.catalog', 'E')
  @ApiOperation({ summary: 'Asignar ubicación física primaria o secundaria a un SKU (RF-02, RF-05)' })
  async assignLocation(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: AssignProductLocationDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.catalogUseCase.assignLocation(
        actor,
        {
          productId,
          locationId: dto.locationId,
          isPrimary: dto.isPrimary,
        },
        req.ip,
      ),
    );
  }

  // --- RF-06 & CB-05: Conversiones UM y Merma por Corte ---

  @Post('products/:productId/convert-uom')
  @RequirePermission('inventory.catalog', 'L')
  @ApiOperation({ summary: 'Calcular conversión exacta a unidad base y empaques equivalentes (RF-06)' })
  async convertUom(
    @Param('productId', ParseUUIDPipe) productId: string,
    @Body() dto: ConvertUomDto,
  ) {
    return unwrapOrThrowHttp(
      await this.uomShrinkageUseCase.convertToBase({
        productId,
        warehouseId: dto.warehouseId,
        uomCode: dto.uomCode,
        quantity: dto.quantity,
      }),
    );
  }

  @Post('cutting-shrinkage')
  @RequirePermission('inventory.adjustments', 'C')
  @ApiOperation({
    summary: 'Registrar merma técnica por corte con validación de umbral mensual y alerta antifraude (CB-05)',
  })
  async registerShrinkage(
    @CurrentUser() actor: AuthenticatedUser,
    @Body() dto: RegisterCuttingShrinkageDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.uomShrinkageUseCase.registerCuttingShrinkage(actor, dto, req.ip),
    );
  }

  // --- RF-07: Kits y Combos ---

  @Put('kits/:kitProductId/components')
  @RequirePermission('inventory.catalog', 'E')
  @ApiOperation({ summary: 'Configurar componentes y ratios de prorrateo de un Kit/Combo (RF-07)' })
  async configureKit(
    @CurrentUser() actor: AuthenticatedUser,
    @Param('kitProductId', ParseUUIDPipe) kitProductId: string,
    @Body() dto: ConfigureKitDto,
    @Req() req: Request,
  ) {
    return unwrapOrThrowHttp(
      await this.kitUseCase.configureKitComponents(
        actor,
        kitProductId,
        dto.components,
        req.ip,
      ),
    );
  }

  @Get('kits/:kitProductId/availability')
  @RequirePermission('inventory.catalog', 'L')
  @ApiOperation({ summary: 'Consultar disponibilidad dinámica del kit según el componente más escaso (RF-07)' })
  async getKitAvailability(
    @Param('kitProductId', ParseUUIDPipe) kitProductId: string,
    @Query('warehouseId', ParseUUIDPipe) warehouseId: string,
  ) {
    return unwrapOrThrowHttp(
      await this.kitUseCase.getDynamicAvailability(kitProductId, warehouseId),
    );
  }
}