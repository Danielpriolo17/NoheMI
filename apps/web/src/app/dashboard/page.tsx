'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle,
  DollarSign,
  PackageX,
  RefreshCw,
  ShieldAlert,
  TrendingUp,
} from 'lucide-react';
import { AppShell } from '@/components/AppShell';
import { apiRequest, ApiError } from '@/lib/api-client';

interface DashboardResponse {
  kpis: {
    invoiceCount: number;
    grossSales: string;
    creditNotesTotal: string;
    netSales: string;
    averageTicket: string;
    operatingExpenses: string;
    openCashShifts: number;
    pendingDispatches: number;
    overdueReceivablesCount: number;
    overdueReceivablesAmount: string;
    lowStockAlertsCount: number;
    unresolvedFraudAlerts: number;
  };
  paymentMethodBreakdown: Array<{
    method: string;
    transactions: number;
    amount: string;
  }>;
}

interface ProfitabilityAbcResponse {
  summary: {
    totalNetRevenue: string;
    totalCogs: string;
    totalGrossProfit: string;
    overallGrossMarginPct: string;
    deadStockValuation: string;
  };
  paretoAbc: Array<{
    productId: string;
    sku: string;
    name: string;
    categoryName: string;
    unitsSold: string;
    netRevenue: string;
    grossProfit: string;
    grossMarginPct: string;
    abcClassByRevenue: 'A' | 'B' | 'C';
    abcClassByProfit: 'A' | 'B' | 'C';
    daysOfInventoryRemaining: number | null;
  }>;
  deadStockBoneInventory: Array<{
    productId: string;
    sku: string;
    name: string;
    physicalQty: string;
    immobilizedCapital: string;
  }>;
}

interface FraudRedFlagsResponse {
  activeAlertsCount: number;
  alerts: Array<{
    id: string;
    ruleCode: string;
    severity: 'MEDIA' | 'ALTA' | 'CRITICA';
    description: string;
    createdAt: string;
    isResolved: boolean;
  }>;
}

export default function ExecutiveDashboardPage() {
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [abcReport, setAbcReport] = useState<ProfitabilityAbcResponse | null>(
    null,
  );
  const [fraudFlags, setFraudFlags] = useState<FraudRedFlagsResponse | null>(
    null,
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [dash, abc, fraud] = await Promise.all([
        apiRequest<DashboardResponse>('/bi-audit/dashboard'),
        apiRequest<ProfitabilityAbcResponse>('/bi-audit/profitability-abc'),
        apiRequest<FraudRedFlagsResponse>('/bi-audit/fraud-red-flags'),
      ]);
      setDashboard(dash);
      setAbcReport(abc);
      setFraudFlags(fraud);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : 'No tiene permisos o no se pudo conectar con BI/Auditoría.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleResolveAlert = async (alertId: string) => {
    try {
      await apiRequest(`/bi-audit/fraud-alerts/${alertId}/resolve`, {
        method: 'POST',
        body: {
          resolutionNotes: 'Revisado y gestionado desde Consola Gerencial BI.',
        },
      });
      void loadAll();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof ApiError ? err.message : 'No se pudo resolver la alerta.',
      );
    }
  };

  const money = (raw: string | undefined) =>
    `$${Number(raw ?? 0).toLocaleString('es-CO', { maximumFractionDigits: 0 })}`;

  return (
    <AppShell>
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-black text-white">
            <BarChart3 className="h-6 w-6 text-amber-400" />
            <span>Dashboard Gerencial, Rentabilidad ABC y Auditoría Antifraude</span>
          </h1>
          <p className="text-xs text-slate-400">
            Indicadores en tiempo real (RF-28), clasificación Pareto ABC (RF-29) y banderas rojas (RF-30 / CB-07).
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadAll()}
          disabled={loading}
          className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-bold text-amber-400 hover:bg-slate-800"
        >
          <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          <span>Actualizar</span>
        </button>
      </div>

      {errorMsg && (
        <div className="mb-4 rounded-xl border border-red-500 bg-red-950/60 p-4 text-sm font-bold text-red-200">
          {errorMsg}
        </div>
      )}

      {dashboard && (
        <>
          {/* Tarjetas KPI (RF-28) */}
          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <article className="rounded-xl border border-slate-800 bg-slate-900 p-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-400">
                <span>VENTAS NETAS DEL MES</span>
                <DollarSign className="h-4 w-4 text-emerald-400" />
              </div>
              <p className="mt-2 text-2xl font-black text-emerald-300">
                {money(dashboard.kpis.netSales)}
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                {dashboard.kpis.invoiceCount} facturas • Ticket prom:{' '}
                {money(dashboard.kpis.averageTicket)}
              </p>
            </article>

            <article className="rounded-xl border border-slate-800 bg-slate-900 p-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-400">
                <span>MARGEN BRUTO GLOBAL</span>
                <TrendingUp className="h-4 w-4 text-amber-400" />
              </div>
              <p className="mt-2 text-2xl font-black text-amber-400">
                {abcReport?.summary.overallGrossMarginPct ?? '0.00'}%
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                Utilidad bruta: {money(abcReport?.summary.totalGrossProfit)}
              </p>
            </article>

            <article className="rounded-xl border border-slate-800 bg-slate-900 p-4">
              <div className="flex items-center justify-between text-xs font-bold text-slate-400">
                <span>CARTERA VENCIDA (CxC)</span>
                <AlertTriangle className="h-4 w-4 text-orange-400" />
              </div>
              <p className="mt-2 text-2xl font-black text-orange-300">
                {money(dashboard.kpis.overdueReceivablesAmount)}
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                {dashboard.kpis.overdueReceivablesCount} factura(s) vencida(s) •{' '}
                {dashboard.kpis.openCashShifts} caja(s) abierta(s)
              </p>
            </article>

            <article className="rounded-xl border border-red-800 bg-slate-900 p-4">
              <div className="flex items-center justify-between text-xs font-bold text-red-300">
                <span>BANDERAS ROJAS ANTIFRAUDE</span>
                <ShieldAlert className="h-4 w-4 text-red-400" />
              </div>
              <p className="mt-2 text-2xl font-black text-red-400">
                {dashboard.kpis.unresolvedFraudAlerts}
              </p>
              <p className="mt-1 text-[11px] text-slate-400">
                Quiebres de stock mín: {dashboard.kpis.lowStockAlertsCount} • Despachos:{' '}
                {dashboard.kpis.pendingDispatches}
              </p>
            </article>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
            {/* Clasificación Pareto ABC (RF-29) */}
            <section className="rounded-xl border border-slate-800 bg-slate-900 p-4 lg:col-span-7">
              <h2 className="mb-3 text-sm font-black uppercase text-white">
                Rentabilidad y Clasificación Pareto ABC (RF-29)
              </h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-700 text-slate-400">
                    <tr>
                      <th className="py-2">SKU / Artículo</th>
                      <th className="py-2 text-right">Ingresos</th>
                      <th className="py-2 text-right">Margen</th>
                      <th className="py-2 text-center">ABC Ing/Util</th>
                      <th className="py-2 text-right">Días Inv.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(abcReport?.paretoAbc ?? []).length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-500">
                          Aún no hay ventas registradas en el periodo.
                        </td>
                      </tr>
                    ) : (
                      abcReport!.paretoAbc.slice(0, 15).map((item) => (
                        <tr key={item.productId} className="border-b border-slate-800">
                          <td className="py-2">
                            <p className="font-black text-amber-400">{item.sku}</p>
                            <p className="text-slate-300">{item.name}</p>
                          </td>
                          <td className="py-2 text-right font-bold">
                            {money(item.netRevenue)}
                          </td>
                          <td className="py-2 text-right font-bold text-emerald-300">
                            {item.grossMarginPct}%
                          </td>
                          <td className="py-2 text-center font-black">
                            <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-amber-300">
                              {item.abcClassByRevenue} / {item.abcClassByProfit}
                            </span>
                          </td>
                          <td className="py-2 text-right text-slate-300">
                            {item.daysOfInventoryRemaining ?? '—'}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Inventario Hueso (Nula rotación) */}
              <div className="mt-5 border-t border-slate-800 pt-4">
                <div className="mb-2 flex items-center justify-between">
                  <h3 className="flex items-center gap-1.5 text-xs font-black uppercase text-orange-300">
                    <PackageX className="h-4 w-4" />
                    <span>Inventario &quot;Hueso&quot; (Capital Inmovilizado)</span>
                  </h3>
                  <span className="text-xs font-black text-orange-300">
                    {money(abcReport?.summary.deadStockValuation)}
                  </span>
                </div>
                <div className="space-y-1.5 text-xs">
                  {(abcReport?.deadStockBoneInventory ?? []).slice(0, 5).map((d) => (
                    <div
                      key={d.productId}
                      className="flex justify-between rounded bg-slate-950 px-3 py-1.5"
                    >
                      <span>
                        <strong className="text-amber-400">{d.sku}</strong> — {d.name} ({d.physicalQty})
                      </span>
                      <span className="font-bold text-orange-300">
                        {money(d.immobilizedCapital)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Consola de Banderas Rojas Antifraude (RF-30 / CB-07) */}
            <section className="rounded-xl border border-red-900/70 bg-slate-900 p-4 lg:col-span-5">
              <h2 className="mb-3 flex items-center gap-2 text-sm font-black uppercase text-red-400">
                <ShieldAlert className="h-5 w-5" />
                <span>Banderas Rojas Antifraude Activas ({fraudFlags?.activeAlertsCount ?? 0})</span>
              </h2>

              <div className="space-y-2.5">
                {(fraudFlags?.alerts ?? []).length === 0 ? (
                  <div className="rounded-lg bg-slate-950 p-6 text-center text-xs font-semibold text-emerald-400">
                    Sin alertas antifraude pendientes de revisión.
                  </div>
                ) : (
                  fraudFlags!.alerts.map((alert) => (
                    <div
                      key={alert.id}
                      className="rounded-lg border border-red-800/80 bg-slate-950 p-3 text-xs"
                    >
                      <div className="mb-1 flex items-center justify-between">
                        <span className="rounded bg-red-600 px-2 py-0.5 text-[10px] font-black text-white">
                          {alert.severity} • {alert.ruleCode}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          {new Date(alert.createdAt).toLocaleString('es-CO')}
                        </span>
                      </div>
                      <p className="mt-1.5 font-medium text-slate-200">
                        {alert.description}
                      </p>
                      <div className="mt-2 flex justify-end">
                        <button
                          type="button"
                          onClick={() => void handleResolveAlert(alert.id)}
                          className="flex items-center gap-1 rounded bg-emerald-600/20 border border-emerald-500 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-600/30"
                        >
                          <CheckCircle className="h-3.5 w-3.5" />
                          <span>Marcar Resuelta</span>
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </AppShell>
  );
}