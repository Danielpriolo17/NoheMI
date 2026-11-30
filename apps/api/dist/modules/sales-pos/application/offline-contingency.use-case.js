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
exports.OfflineContingencyUseCase = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const crypto_1 = require("crypto");
const ports_1 = require("../../../shared/application/ports");
const prisma_service_1 = require("../../../shared/infra/prisma.service");
const pos_invoicing_use_case_1 = require("./pos-invoicing.use-case");
let OfflineContingencyUseCase = class OfflineContingencyUseCase {
    prisma;
    posInvoicing;
    auditLogger;
    constructor(prisma, posInvoicing, auditLogger) {
        this.prisma = prisma;
        this.posInvoicing = posInvoicing;
        this.auditLogger = auditLogger;
    }
    async syncOfflineBatch(actor, batch, ipAddress) {
        const results = [];
        let syncedCount = 0;
        let failedCount = 0;
        for (const item of batch) {
            const res = await this.posInvoicing.createInvoice(actor, { ...item, isContingency: true }, ipAddress);
            if (res.isOk) {
                syncedCount += 1;
                results.push({
                    idempotencyKey: item.idempotencyKey,
                    status: 'SYNCED',
                    invoiceId: String(res.value.id),
                    fullNumber: String(res.value.fullNumber),
                    idempotentReplay: Boolean(res.value.idempotentReplay),
                });
            }
            else {
                failedCount += 1;
                results.push({
                    idempotencyKey: item.idempotencyKey,
                    status: 'FAILED',
                    error: res.error,
                });
            }
        }
        return {
            totalReceived: batch.length,
            syncedCount,
            failedCount,
            results,
        };
    }
    async transmitPendingElectronicInvoices(actor, branchId, ipAddress) {
        const pending = await this.prisma.invoice.findMany({
            where: {
                status: {
                    in: [
                        client_1.InvoiceStatus.EMITIDA_LOCAL,
                        client_1.InvoiceStatus.CONTINGENCIA_PENDIENTE,
                    ],
                },
                ...(branchId ? { branchId } : {}),
            },
            orderBy: [{ issuedAt: 'asc' }, { consecutive: 'asc' }],
            take: 100,
        });
        const transmitted = [];
        for (const inv of pending) {
            const cufe = (0, crypto_1.createHash)('sha384')
                .update(`${inv.fullNumber}|${inv.issuedAt.toISOString()}|${inv.grandTotal.toString()}|NOHEMI`)
                .digest('hex');
            await this.prisma.invoice.update({
                where: { id: inv.id },
                data: {
                    status: client_1.InvoiceStatus.TRANSMITIDA_DIAN,
                    cufe,
                },
            });
            await this.auditLogger.log({
                userId: actor.userId,
                branchId: inv.branchId,
                ipAddress,
                module: 'SALES_FISCAL_SYNC',
                action: 'INVOICE_TRANSMITTED_TO_DIAN',
                entityName: 'Invoice',
                entityId: inv.id,
                beforeData: { status: inv.status },
                afterData: { status: client_1.InvoiceStatus.TRANSMITIDA_DIAN, cufe },
            });
            transmitted.push({
                invoiceId: inv.id,
                fullNumber: inv.fullNumber,
                cufe,
            });
        }
        return {
            transmittedCount: transmitted.length,
            transmitted,
        };
    }
};
exports.OfflineContingencyUseCase = OfflineContingencyUseCase;
exports.OfflineContingencyUseCase = OfflineContingencyUseCase = __decorate([
    (0, common_1.Injectable)(),
    __param(2, (0, common_1.Inject)(ports_1.AUDIT_LOGGER_PORT)),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        pos_invoicing_use_case_1.PosInvoicingUseCase, Object])
], OfflineContingencyUseCase);
//# sourceMappingURL=offline-contingency.use-case.js.map