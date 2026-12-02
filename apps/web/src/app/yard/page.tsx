'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertOctagon,
  Boxes,
  CheckCircle2,
  PackageCheck,
  QrCode,
  ShieldAlert,
  Truck,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { apiRequest, ApiError } from '@/lib/api-client';

interface GateScanSuccess {
  authorized: boolean;
  burnedAt: string;
  orderNumber: string;
  invoiceNumber: string;
  status: string;
  customer: { taxId: string; fullName: string };
  vehiclePlate: string | null;
  driverName: string | null;
  itemsToVerifyPhysically: Array<{
    sku: string;
    name: string;
    uomCode: string;
    soldQty: string;
  }>;
}

interface PendingCustodyInvoice {
  invoiceId: string;
  fullNumber: string;
  issuedAt: string;
  storageDays: number;
  exceedsStoragePolicy: boolean;
  customer: { id: string; taxId: string; fullName: string; phone: string | null };
  pendingItems: Array<{
    invoiceItemId: string;
    productId: string;
    sku: string;
    productName: string;
    warehouseId: string;
    soldQtyInBase: string;
    deliveredQtyInBase: string;
    custodyPendingInBase: string;
  }>;
}

interface DispatchRow {
  id: string;
  orderNumber: string;
  deliveryAddress: string;
  zone: string | null;
  status: string;
  gatePassToken: string;
  gatePassBurnedAt: string | null;
  vehiclePlate: string | null;
  driverName: string | null;
  invoice: {
    fullNumber: string;
    customer: { fullName: string; taxId: string };
  };
}

export default function YardAndGatePage() {
  const [activeTab, setActiveTab] = useState<'GATE' | 'CUSTODY' | 'DISPATCH'>(
    'GATE',
  );

  // Portería QR único (CB-07)
  const [gateToken, setGateToken] = useState('');
  const [gateResult, setGateResult] = useState<GateScanSuccess | null>(null);
  const [gateError, setGateError] = useState<string | null>(null);
  const [scanningGate, setScanningGate] = useState(false);

  // Custodia (RF-15)
  const [custodyList, setCustodyList] = useState<PendingCustodyInvoice[]>([]);
  const [pickupName, setPickupName] = useState('');
  const [pickupDoc, setPickupDoc] = useState('');
  const [withdrawQuantities, setWithdrawQuantities] = useState<
    Record<string, string>
  >({});
  const [custodyMsg, setCustodyMsg] = useState<string | null>(null);

  // Despachos y Stock Fantasma (RF-16 / CB-02)
  const [dispatches, setDispatches] = useState<DispatchRow[]>([]);
  const [phantomProductId, setPhantomProductId] = useState('');
  const [phantomWarehouseId, setPhantomWarehouseId] = useState('');
  const [phantomNotes, setPhantomNotes] = useState('');
  const [phantomResult, setPhantomResult] = useState<string | null>(null);

  const loadYardData = useCallback(async () => {
    try {
      const [cust, disp] = await Promise.all([
        apiRequest<PendingCustodyInvoice[]>('/sales-pos/custody/pending'),
        apiRequest<DispatchRow[]>('/sales-pos/dispatches'),
      ]);
      setCustodyList(cust);
      setDispatches(disp);
    } catch {
      // Mantiene pantalla usable si el rol solo tiene permiso de portería
    }
  }, []);

  useEffect(() => {
    void loadYardData();
  }, [loadYardData]);

  const handleGateScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gateToken.trim()) return;
    setScanningGate(true);
    setGateError(null);
    setGateResult(null);

    try {
      const res = await apiRequest<GateScanSuccess>('/sales-pos/gate/scan', {
        method: 'POST',
        body: { gatePassToken: gateToken.trim() },
      });
      setGateResult(res);
      setGateToken('');
      void loadYardData();
    } catch (err: unknown) {
      setGateError(
        err instanceof ApiError
          ? err.message
          : 'Error validando código de portería.',
      );
    } finally {
      setScanningGate(false);
    }
  };

  const handleCustodyVoucher = async (inv: PendingCustodyInvoice) => {
    setCustodyMsg(null);
    const items = inv.pendingItems
      .map((item) => ({
        invoiceItemId: item.invoiceItemId,
        qtyInBase: Number(withdrawQuantities[item.invoiceItemId] || 0),
      }))
      .filter((i) => i.qtyInBase > 0);

    if (items.length === 0 || !pickupName.trim() || !pickupDoc.trim()) {
      setCustodyMsg(
        'Ingrese nombre, documento de quien retira y al menos una cantidad > 0.',
      );
      return;
    }

    try {
      const res = await apiRequest<{ voucherNumber: string }>(
        `/sales-pos/invoices/${inv.invoiceId}/custody-vouchers`,
        {
          method: 'POST',
          body: {
            pickedUpByName: pickupName,
            pickedUpByDoc: pickupDoc,
            items,
          },
        },
      );
      setCustodyMsg(
        `Vale de Retiro Parcial ${res.voucherNumber} emitido correctamente.`,
      );
      setWithdrawQuantities({});
      void loadYardData();
    } catch (err: unknown) {
      setCustodyMsg(
        err instanceof ApiError ? err.message : 'No se pudo emitir el vale.',
      );
    }
  };

  const handleReportPhantom = async (e: React.FormEvent) => {
    e.preventDefault();
    setPhantomResult(null);

    try {
      const res = await apiRequest<{
        skuBlocked: string;
        urgentCycleCount: { countNumber: string };
        availableSubstitutes: Array<{ sku: string; name: string }>;
      }>('/sales-pos/dispatches/phantom-stock', {
        method: 'POST',
        body: {
          productId: phantomProductId.trim(),
          warehouseId: phantomWarehouseId.trim(),
          notes: phantomNotes.trim(),
        },
      });
      const subs =
        res.availableSubstitutes.length > 0
          ? ` Sustitutos disponibles: ${res.availableSubstitutes.map((s) => s.sku).join(', ')}.`
          : ' Sin sustitutos configurados.';
      setPhantomResult(
        `CB-02 ejecutado: SKU ${res.skuBlocked} BLOQUEADO para venta. Conteo urgente ${res.urgentCycleCount.countNumber} creado.${subs}`,
      );
      setPhantomNotes('');
    } catch (err: unknown) {
      setPhantomResult(
        err instanceof ApiError
          ? err.message
          : 'Error reportando stock fantasma.',
      );
    }
  };

  return (
    <AppShell>
      <div className="mb-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('GATE')}
          className={`flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-black ${
            activeTab === 'GATE'
              ? 'bg-amber-500 text-slate-950'
              : 'bg-slate-900 text-slate-200 border border-slate-700'
          }`}
        >
          <QrCode className="h-5 w-5" />
          <span>Portería QR Único (CB-07)</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('CUSTODY')}
          className={`flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-black ${
            activeTab === 'CUSTODY'
              ? 'bg-amber-500 text-slate-950'
              : 'bg-slate-900 text-slate-200 border border-slate-700'
          }`}
        >
          <Boxes className="h-5 w-5" />
          <span>Entregas Parciales / Custodia ({custodyList.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('DISPATCH')}
          className={`flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-black ${
            activeTab === 'DISPATCH'
              ? 'bg-amber-500 text-slate-950'
              : 'bg-slate-900 text-slate-200 border border-slate-700'
          }`}
        >
          <Truck className="h-5 w-5" />
          <span>Despachos y Stock Fantasma (CB-02)</span>
        </button>
      </div>

      {/* TAB 1: PORTERÍA QR ÚNICO */}
      {activeTab === 'GATE' && (
        <section className="mx-auto max-w-2xl rounded-2xl border-2 border-slate-800 bg-slate-900 p-6">
          <h1 className="text-xl font-black text-white">
            Validación Única de Salida en Portería (RF-16 / CB-07)
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Escanee el código QR/barras de la orden de despacho. El pase se quema
            atómicamente al primer escaneo; cualquier intento repetido dispara alerta crítica.
          </p>

          <form onSubmit={handleGateScan} className="mt-4 flex flex-col gap-3 sm:flex-row">
            <input
              type="text"
              autoFocus
              required
              value={gateToken}
              onChange={(e) => setGateToken(e.target.value)}
              placeholder="GATE-FE-1-XXXXXXXX"
              className="flex-1 rounded-xl border-2 border-slate-700 bg-slate-950 px-4 py-3.5 text-lg font-black tracking-wider text-amber-300 focus:border-amber-400 focus:outline-none"
            />
            <button
              type="submit"
              disabled={scanningGate}
              className="rounded-xl bg-amber-500 px-6 py-3.5 text-sm font-black uppercase text-slate-950 hover:bg-amber-400 disabled:opacity-50"
            >
              {scanningGate ? 'Validando...' : 'Validar Salida'}
            </button>
          </form>

          {gateError && (
            <div className="mt-5 rounded-xl border-2 border-red-500 bg-red-950/80 p-5 text-red-100">
              <div className="flex items-center gap-3">
                <ShieldAlert className="h-8 w-8 shrink-0 text-red-400" />
                <div>
                  <p className="text-lg font-black uppercase">SALIDA DENEGADA</p>
                  <p className="text-sm font-semibold">{gateError}</p>
                </div>
              </div>
            </div>
          )}

          {gateResult && (
            <div className="mt-5 rounded-xl border-2 border-emerald-500 bg-emerald-950/50 p-5">
              <div className="mb-3 flex items-center gap-3 text-emerald-300">
                <CheckCircle2 className="h-8 w-8 shrink-0" />
                <div>
                  <p className="text-lg font-black uppercase">
                    SALIDA AUTORIZADA — PASE QUEMADO
                  </p>
                  <p className="text-xs text-emerald-200">
                    Factura {gateResult.invoiceNumber} • Orden {gateResult.orderNumber} • Cliente:{' '}
                    {gateResult.customer.fullName}
                  </p>
                </div>
              </div>

              <h3 className="mb-2 text-xs font-black uppercase text-slate-300">
                Checklist Físico en Vehículo / Patio:
              </h3>
              <ul className="space-y-1.5 text-sm">
                {gateResult.itemsToVerifyPhysically.map((it) => (
                  <li
                    key={it.sku}
                    className="flex justify-between rounded-lg bg-slate-950 px-3 py-2 font-bold"
                  >
                    <span>
                      <span className="text-amber-400">{it.sku}</span> — {it.name}
                    </span>
                    <span className="text-emerald-300">
                      {it.soldQty} {it.uomCode}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      {/* TAB 2: CUSTODIA Y VALES DE RETIRO PARCIAL */}
      {activeTab === 'CUSTODY' && (
        <section className="space-y-4">
          <div className="grid grid-cols-1 gap-3 rounded-xl border border-slate-800 bg-slate-900 p-4 sm:grid-cols-2">
            <input
              type="text"
              value={pickupName}
              onChange={(e) => setPickupName(e.target.value)}
              placeholder="Nombre completo de quien retira en patio"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm font-bold text-white"
            />
            <input
              type="text"
              value={pickupDoc}
              onChange={(e) => setPickupDoc(e.target.value)}
              placeholder="Cédula / Documento (validado contra autorizados)"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm font-bold text-white"
            />
          </div>

          {custodyMsg && (
            <div className="rounded-lg border border-amber-500 bg-amber-950/60 px-4 py-2.5 text-xs font-bold text-amber-200">
              {custodyMsg}
            </div>
          )}

          {custodyList.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-8 text-center text-sm text-slate-400">
              No hay facturas con material pendiente en custodia.
            </div>
          ) : (
            custodyList.map((inv) => (
              <article
                key={inv.invoiceId}
                className="rounded-xl border border-slate-800 bg-slate-900 p-4"
              >
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-black text-amber-400">
                      Factura {inv.fullNumber} — {inv.customer.fullName}
                    </h2>
                    <p className="text-xs text-slate-400">
                      Antigüedad en patio: {inv.storageDays} días
                      {inv.exceedsStoragePolicy && (
                        <span className="ml-2 rounded bg-red-600 px-2 py-0.5 font-black text-white">
                          SUPERA POLÍTICA ALMACENAMIENTO
                        </span>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCustodyVoucher(inv)}
                    className="flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-emerald-400"
                  >
                    <PackageCheck className="h-4 w-4" />
                    <span>Emitir Vale de Retiro</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {inv.pendingItems.map((item) => (
                    <div
                      key={item.invoiceItemId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-950 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-black text-amber-400">{item.sku}</span>{' '}
                        <span className="font-semibold text-white">
                          {item.productName}
                        </span>
                        <p className="text-slate-400">
                          Pendiente en custodia:{' '}
                          <strong className="text-emerald-300">
                            {item.custodyPendingInBase}
                          </strong>
                        </p>
                      </div>
                      <input
                        type="number"
                        min={0}
                        max={Number(item.custodyPendingInBase)}
                        step="any"
                        value={withdrawQuantities[item.invoiceItemId] ?? ''}
                        onChange={(e) =>
                          setWithdrawQuantities((prev) => ({
                            ...prev,
                            [item.invoiceItemId]: e.target.value,
                          }))
                        }
                        placeholder="Cant. a retirar"
                        className="w-36 rounded border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-right font-bold text-white"
                      />
                    </div>
                  ))}
                </div>
              </article>
            ))
          )}
        </section>
      )}

      {/* TAB 3: DESPACHOS Y STOCK FANTASMA CB-02 */}
      {activeTab === 'DISPATCH' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 lg:col-span-8">
            <h2 className="mb-3 text-sm font-black uppercase text-white">
              Órdenes de Despacho Recientes (RF-16)
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-700 text-slate-400">
                  <tr>
                    <th className="py-2">Orden / Factura</th>
                    <th className="py-2">Cliente / Zona</th>
                    <th className="py-2">Estado</th>
                    <th className="py-2">Pase Portería QR</th>
                  </tr>
                </thead>
                <tbody>
                  {dispatches.map((d) => (
                    <tr key={d.id} className="border-b border-slate-800">
                      <td className="py-2">
                        <p className="font-black text-amber-400">{d.orderNumber}</p>
                        <p className="text-slate-400">{d.invoice.fullNumber}</p>
                      </td>
                      <td className="py-2">
                        <p className="font-semibold text-white">
                          {d.invoice.customer.fullName}
                        </p>
                        <p className="text-slate-400">{d.deliveryAddress}</p>
                      </td>
                      <td className="py-2">
                        <span className="rounded bg-slate-800 px-2 py-1 font-bold text-amber-300">
                          {d.status}
                        </span>
                      </td>
                      <td className="py-2 font-mono text-[11px]">
                        {d.gatePassBurnedAt ? (
                          <span className="text-emerald-400">QUEMADO</span>
                        ) : (
                          <span className="text-slate-200">{d.gatePassToken}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="rounded-xl border-2 border-red-800 bg-slate-900 p-4 lg:col-span-4">
            <h2 className="mb-1 flex items-center gap-2 text-sm font-black uppercase text-red-400">
              <AlertOctagon className="h-5 w-5" />
              <span>Reportar Stock Fantasma (CB-02)</span>
            </h2>
            <p className="mb-3 text-xs text-slate-400">
              Si el sistema muestra existencias pero físicamente hay 0, bloquee el SKU
              y dispare conteo cíclico urgente.
            </p>

            <form onSubmit={handleReportPhantom} className="space-y-2.5">
              <input
                type="text"
                required
                value={phantomProductId}
                onChange={(e) => setPhantomProductId(e.target.value)}
                placeholder="UUID del Producto (SKU)"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
              <input
                type="text"
                required
                value={phantomWarehouseId}
                onChange={(e) => setPhantomWarehouseId(e.target.value)}
                placeholder="UUID de la Bodega"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
              <textarea
                required
                minLength={5}
                rows={3}
                value={phantomNotes}
                onChange={(e) => setPhantomNotes(e.target.value)}
                placeholder="Detalle del hallazgo físico en estantería/patio"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              />
              <button
                type="submit"
                className="w-full rounded-lg bg-red-600 py-2.5 text-xs font-black uppercase text-white hover:bg-red-500"
              >
                Bloquear SKU y Crear Conteo Urgente
              </button>
            </form>

            {phantomResult && (
              <div className="mt-3 rounded-lg border border-amber-500 bg-amber-950/60 p-2.5 text-xs font-bold text-amber-200">
                {phantomResult}
              </div>
            )}
          </section>
        </div>
      )}
    </AppShell>
  );
}