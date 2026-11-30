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
Object.defineProperty(exports, "__esModule", { value: true });
exports.KardexSerialsUseCase = void 0;
const common_1 = require("@nestjs/common");
const decimal_1 = require("../../../shared/domain/decimal");
const domain_error_1 = require("../../../shared/domain/domain-error");
const result_1 = require("../../../shared/domain/result");
const prisma_service_1 = require("../../../shared/infra/prisma.service");
let KardexSerialsUseCase = class KardexSerialsUseCase {
    prisma;
    constructor(prisma) {
        this.prisma = prisma;
    }
    async getKardex(params) {
        const take = Math.min(Math.max(params.limit ?? 100, 1), 500);
        const movements = await this.prisma.kardexMovement.findMany({
            where: {
                productId: params.productId,
                ...(params.warehouseId ? { warehouseId: params.warehouseId } : {}),
                ...(params.from || params.to
                    ? {
                        createdAt: {
                            ...(params.from ? { gte: new Date(params.from) } : {}),
                            ...(params.to ? { lte: new Date(params.to) } : {}),
                        },
                    }
                    : {}),
            },
            include: {
                warehouse: { select: { code: true, name: true } },
                user: { select: { username: true, fullName: true } },
            },
            orderBy: { createdAt: 'desc' },
            take,
        });
        const balances = await this.prisma.inventoryBalance.findMany({
            where: {
                productId: params.productId,
                ...(params.warehouseId ? { warehouseId: params.warehouseId } : {}),
            },
            include: {
                warehouse: { select: { code: true, name: true } },
            },
        });
        return { balances, movements };
    }
    async getReorderSuggestions(warehouseId) {
        const rows = await this.prisma.$queryRaw `
      SELECT
        ib."productId",
        p."sku",
        p."name" AS "productName",
        ib."warehouseId",
        w."code" AS "warehouseCode",
        ib."availableQty"::text AS "availableQty",
        ib."minStock"::text AS "minStock",
        ib."maxStock"::text AS "maxStock",
        GREATEST(ib."maxStock" - ib."availableQty", 0)::text AS "suggestedOrderQty",
        ib."salesBlocked"
      FROM "inventory_balances" ib
      INNER JOIN "products" p ON p."id" = ib."productId"
      INNER JOIN "warehouses" w ON w."id" = ib."warehouseId"
      WHERE ib."minStock" > 0
        AND ib."availableQty" <= ib."minStock"
        AND (${warehouseId ?? null}::uuid IS NULL OR ib."warehouseId" = ${warehouseId ?? null}::uuid)
      ORDER BY (ib."minStock" - ib."availableQty") DESC
      LIMIT 200
    `;
        return rows;
    }
    async setStockThresholds(input) {
        if (input.maxStock > 0 && input.maxStock < input.minStock) {
            return (0, result_1.err)((0, domain_error_1.domainError)('VALIDATION_ERROR', 'El stock máximo no puede ser menor al stock mínimo.', 400));
        }
        const updated = await this.prisma.inventoryBalance.upsert({
            where: {
                productId_warehouseId: {
                    productId: input.productId,
                    warehouseId: input.warehouseId,
                },
            },
            update: {
                minStock: new decimal_1.Decimal(input.minStock).toFixed(4),
                maxStock: new decimal_1.Decimal(input.maxStock).toFixed(4),
            },
            create: {
                productId: input.productId,
                warehouseId: input.warehouseId,
                minStock: new decimal_1.Decimal(input.minStock).toFixed(4),
                maxStock: new decimal_1.Decimal(input.maxStock).toFixed(4),
            },
        });
        return (0, result_1.ok)(updated);
    }
    async traceSerial(serialNumber) {
        const serial = await this.prisma.productSerial.findUnique({
            where: { serialNumber: serialNumber.trim() },
            include: {
                product: {
                    select: {
                        id: true,
                        sku: true,
                        name: true,
                        manufacturerRef: true,
                        brand: { select: { name: true } },
                    },
                },
            },
        });
        if (!serial) {
            return (0, result_1.err)((0, domain_error_1.domainError)('NOT_FOUND', `Número de serie '${serialNumber}' no registrado en el sistema.`, 404));
        }
        const [receipt, invoice] = await Promise.all([
            serial.goodsReceiptId
                ? this.prisma.goodsReceipt.findUnique({
                    where: { id: serial.goodsReceiptId },
                    select: {
                        id: true,
                        receiptNumber: true,
                        supplierInvoiceNum: true,
                        createdAt: true,
                        purchaseOrder: {
                            select: {
                                orderNumber: true,
                                supplier: { select: { businessName: true, taxId: true } },
                            },
                        },
                    },
                })
                : null,
            serial.invoiceId
                ? this.prisma.invoice.findUnique({
                    where: { id: serial.invoiceId },
                    select: {
                        id: true,
                        fullNumber: true,
                        issuedAt: true,
                        customer: { select: { taxId: true, fullName: true } },
                    },
                })
                : null,
        ]);
        return (0, result_1.ok)({
            serialNumber: serial.serialNumber,
            status: serial.status,
            warrantyUntil: serial.warrantyUntil,
            product: serial.product,
            originPurchaseReceipt: receipt,
            saleInvoice: invoice,
        });
    }
};
exports.KardexSerialsUseCase = KardexSerialsUseCase;
exports.KardexSerialsUseCase = KardexSerialsUseCase = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], KardexSerialsUseCase);
//# sourceMappingURL=kardex-serials.use-case.js.map