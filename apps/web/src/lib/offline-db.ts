import Dexie, { Table } from 'dexie';
import {
  CreatePosInvoicePayload,
  CustomerSummary,
  FastSearchProduct,
} from '@/types/erp';
import { apiRequest } from './api-client';

export interface CachedProductRecord extends FastSearchProduct {
  syncedAt: string;
}

export interface CachedCustomerRecord extends CustomerSummary {
  syncedAt: string;
}

export interface OfflineInvoiceQueueRecord {
  id?: number;
  idempotencyKey: string;
  localContingencyNumber: string;
  createdAt: string;
  grandTotal: string;
  customerName: string;
  payload: CreatePosInvoicePayload;
  syncStatus: 'PENDING' | 'SYNCED' | 'FAILED';
  lastError?: string;
  syncedInvoiceNumber?: string;
}

class NohemiPosOfflineDB extends Dexie {
  products!: Table<CachedProductRecord, string>;
  customers!: Table<CachedCustomerRecord, string>;
  offlineInvoices!: Table<OfflineInvoiceQueueRecord, number>;

  constructor() {
    super('NohemiPosOfflineDB');
    this.version(1).stores({
      products: 'id, sku, matchedBarcode, name',
      customers: 'id, taxId, fullName',
      offlineInvoices: '++id, &idempotencyKey, syncStatus, createdAt',
    });
  }
}

export const offlineDb = new NohemiPosOfflineDB();

/**
 * Descarga catálogo y clientes autorizados a IndexedDB para operación sin internet (RNF-02).
 */
export async function syncReferenceDataToLocal(
  warehouseId?: string,
): Promise<{ productsCount: number; customersCount: number }> {
  const queryWarehouse = warehouseId
    ? `&warehouseId=${encodeURIComponent(warehouseId)}`
    : '';

  const [products, customers] = await Promise.all([
    apiRequest<FastSearchProduct[]>(
      `/inventory/products/search?q=&limit=100${queryWarehouse}`,
    ),
    apiRequest<CustomerSummary[]>('/sales-pos/customers?q='),
  ]);

  const syncedAt = new Date().toISOString();

  await offlineDb.transaction(
    'rw',
    offlineDb.products,
    offlineDb.customers,
    async () => {
      if (products.length > 0) {
        await offlineDb.products.bulkPut(
          products.map((p) => ({ ...p, syncedAt })),
        );
      }
      if (customers.length > 0) {
        await offlineDb.customers.bulkPut(
          customers.map((c) => ({ ...c, syncedAt })),
        );
      }
    },
  );

  return {
    productsCount: products.length,
    customersCount: customers.length,
  };
}

/**
 * Búsqueda ultra rápida local (<10 ms) cuando el POS está en modo Offline.
 */
export async function searchLocalCatalog(
  query: string,
  limit = 25,
): Promise<CachedProductRecord[]> {
  const q = query.trim().toLowerCase();
  if (!q) {
    return offlineDb.products.limit(limit).toArray();
  }

  return offlineDb.products
    .filter(
      (p) =>
        p.sku.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        (p.matchedBarcode?.toLowerCase() === q) ||
        (p.manufacturerRef?.toLowerCase().includes(q) ?? false),
    )
    .limit(limit)
    .toArray();
}

/**
 * Encola una factura emitida en modo contingencia offline (CB-01).
 */
export async function enqueueOfflineInvoice(record: {
  idempotencyKey: string;
  localContingencyNumber: string;
  grandTotal: string;
  customerName: string;
  payload: CreatePosInvoicePayload;
}): Promise<number> {
  return offlineDb.offlineInvoices.add({
    ...record,
    createdAt: new Date().toISOString(),
    syncStatus: 'PENDING',
  });
}

/**
 * Transmite la cola offline en orden cronológico estricto FIFO al restablecer la red (CB-01).
 */
export async function flushOfflineInvoiceQueue(): Promise<{
  processed: number;
  synced: number;
  failed: number;
}> {
  const pending = await offlineDb.offlineInvoices
    .where('syncStatus')
    .anyOf(['PENDING', 'FAILED'])
    .sortBy('createdAt');

  if (pending.length === 0) {
    return { processed: 0, synced: 0, failed: 0 };
  }

  const response = await apiRequest<{
    totalReceived: number;
    syncedCount: number;
    failedCount: number;
    results: Array<{
      idempotencyKey: string;
      status: 'SYNCED' | 'FAILED';
      fullNumber?: string;
      error?: { message?: string };
    }>;
  }>('/sales-pos/offline/sync-batch', {
    method: 'POST',
    body: {
      invoices: pending.map((item) => ({
        ...item.payload,
        isContingency: true,
      })),
    },
    timeoutMs: 25000,
  });

  const resultMap = new Map(
    response.results.map((r) => [r.idempotencyKey, r]),
  );

  for (const item of pending) {
    const res = resultMap.get(item.idempotencyKey);
    if (!res || item.id === undefined) continue;

    if (res.status === 'SYNCED') {
      await offlineDb.offlineInvoices.update(item.id, {
        syncStatus: 'SYNCED',
        syncedInvoiceNumber: res.fullNumber,
        lastError: undefined,
      });
    } else {
      await offlineDb.offlineInvoices.update(item.id, {
        syncStatus: 'FAILED',
        lastError: res.error?.message ?? 'Error al sincronizar factura.',
      });
    }
  }

  return {
    processed: pending.length,
    synced: response.syncedCount,
    failed: response.failedCount,
  };
}