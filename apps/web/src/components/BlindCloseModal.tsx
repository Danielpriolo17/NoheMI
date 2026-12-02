'use client';

import React, { useMemo, useState } from 'react';
import { Banknote, Lock, ShieldCheck, X } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api-client';

const COP_DENOMINATIONS = [
  100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100,
];

interface BlindCloseModalProps {
  isOpen: boolean;
  mode: 'CLOSE_BLIND' | 'CASH_DROP';
  cashShiftId: string;
  onClose: () => void;
  onShiftClosed: () => void;
  onDropCompleted: (message: string) => void;
}

export function BlindCloseModal({
  isOpen,
  mode,
  cashShiftId,
  onClose,
  onShiftClosed,
  onDropCompleted,
}: BlindCloseModalProps) {
  const [counts, setCounts] = useState<Record<number, number>>(() =>
    Object.fromEntries(COP_DENOMINATIONS.map((d) => [d, 0])),
  );
  const [declaredCards, setDeclaredCards] = useState('0');
  const [declaredTransfers, setDeclaredTransfers] = useState('0');
  const [declaredChecks, setDeclaredChecks] = useState('0');

  // Campos de Sangría (RF-19)
  const [dropAmount, setDropAmount] = useState('');
  const [dropDestination, setDropDestination] = useState<
    'BOVEDA' | 'CONSIGNACION' | 'CAJA_MENOR'
  >('BOVEDA');
  const [receiverUsername, setReceiverUsername] = useState('admin');
  const [receiverPin, setReceiverPin] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resultBanner, setResultBanner] = useState<string | null>(null);

  const totalDeclaredCash = useMemo(
    () =>
      COP_DENOMINATIONS.reduce(
        (acc, denom) => acc + denom * (counts[denom] || 0),
        0,
      ),
    [counts],
  );

  if (!isOpen) return null;

  const handleCloseBlind = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const denominations = COP_DENOMINATIONS.map((denomination) => ({
        denomination,
        quantity: counts[denomination] || 0,
      }));

      await apiRequest(`/treasury/cash-shifts/${cashShiftId}/close-blind`, {
        method: 'POST',
        body: {
          denominations,
          declaredCards: Number(declaredCards) || 0,
          declaredTransfers: Number(declaredTransfers) || 0,
          declaredChecks: Number(declaredChecks) || 0,
        },
      });

      setResultBanner(
        'Turno sellado correctamente bajo Arqueo Ciego. Los saldos teóricos fueron conciliados en Gerencia.',
      );
      setTimeout(() => {
        setResultBanner(null);
        onShiftClosed();
      }, 1200);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof ApiError ? err.message : 'Error al cerrar turno de caja.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleCashDrop = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const res = await apiRequest<{
        amount: string;
        destination: string;
        receivedBy: string;
      }>(`/treasury/cash-shifts/${cashShiftId}/drops`, {
        method: 'POST',
        body: {
          amount: Number(dropAmount),
          destination: dropDestination,
          receiverUsername,
          receiverPin,
        },
      });

      setDropAmount('');
      setReceiverPin('');
      onDropCompleted(
        `Sangría registrada por $${Number(res.amount).toLocaleString('es-CO')} hacia ${res.destination} (Recibió: ${res.receivedBy}).`,
      );
      onClose();
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof ApiError ? err.message : 'Error al registrar sangría.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border-2 border-amber-500 bg-slate-900 p-6 text-white shadow-2xl">
        <div className="mb-4 flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            {mode === 'CLOSE_BLIND' ? (
              <Lock className="h-6 w-6 text-amber-400" />
            ) : (
              <Banknote className="h-6 w-6 text-emerald-400" />
            )}
            <div>
              <h2 className="text-lg font-black">
                {mode === 'CLOSE_BLIND'
                  ? 'Cierre de Caja — Arqueo Ciego (RF-20 / CB-07)'
                  : 'Retiro Parcial de Efectivo — Sangría (RF-19)'}
              </h2>
              <p className="text-xs text-slate-400">
                {mode === 'CLOSE_BLIND'
                  ? 'El saldo teórico del sistema permanece oculto. Declare exactamente lo contado físicamente.'
                  : 'Requiere doble confirmación digital con usuario y PIN del Tesorero o Administrador.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {mode === 'CLOSE_BLIND' ? (
          <form onSubmit={handleCloseBlind} className="space-y-4">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {COP_DENOMINATIONS.map((denom) => (
                <div
                  key={denom}
                  className="rounded-lg border border-slate-700 bg-slate-950 p-2"
                >
                  <label className="block text-[11px] font-bold text-amber-400">
                    ${denom.toLocaleString('es-CO')}
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={counts[denom] ?? 0}
                    onChange={(e) =>
                      setCounts((prev) => ({
                        ...prev,
                        [denom]: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="mt-1 w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-right text-sm font-bold text-white focus:border-amber-400 focus:outline-none"
                  />
                </div>
              ))}
            </div>

            <div className="flex items-center justify-between rounded-lg border border-emerald-700 bg-emerald-950/40 px-4 py-2.5">
              <span className="text-xs font-bold uppercase text-emerald-300">
                Efectivo Físico Contado
              </span>
              <span className="text-xl font-black text-emerald-300">
                ${totalDeclaredCash.toLocaleString('es-CO')}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-300">
                  Total Vouchers Tarjetas
                </label>
                <input
                  type="number"
                  min={0}
                  value={declaredCards}
                  onChange={(e) => setDeclaredCards(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-300">
                  Total Transferencias
                </label>
                <input
                  type="number"
                  min={0}
                  value={declaredTransfers}
                  onChange={(e) => setDeclaredTransfers(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-300">
                  Total Cheques
                </label>
                <input
                  type="number"
                  min={0}
                  value={declaredChecks}
                  onChange={(e) => setDeclaredChecks(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm font-bold text-white focus:border-amber-400 focus:outline-none"
                />
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-red-500 bg-red-950/60 px-3 py-2 text-xs font-bold text-red-200">
                {errorMsg}
              </div>
            )}
            {resultBanner && (
              <div className="rounded-lg border border-emerald-500 bg-emerald-950/70 px-3 py-2 text-xs font-bold text-emerald-200">
                {resultBanner}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-bold text-slate-200 hover:bg-slate-800"
              >
                Cancelar (Esc)
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-amber-500 px-5 py-2 text-sm font-black text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                {submitting ? 'Sellando turno...' : 'Confirmar y Sellar Turno'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleCashDrop} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-slate-300">
                  Monto a Retirar (COP)
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  value={dropAmount}
                  onChange={(e) => setDropAmount(e.target.value)}
                  placeholder="2000000"
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-lg font-black text-emerald-300 focus:border-amber-400 focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold uppercase text-slate-300">
                  Destino del Efectivo
                </label>
                <select
                  value={dropDestination}
                  onChange={(e) =>
                    setDropDestination(
                      e.target.value as 'BOVEDA' | 'CONSIGNACION' | 'CAJA_MENOR',
                    )
                  }
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm font-bold text-white focus:border-amber-400 focus:outline-none"
                >
                  <option value="BOVEDA">Bóveda Central</option>
                  <option value="CONSIGNACION">Consignación Bancaria</option>
                  <option value="CAJA_MENOR">Caja Menor Autorizada</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 rounded-lg border border-slate-700 bg-slate-950 p-3 sm:grid-cols-2">
              <div className="sm:col-span-2 flex items-center gap-2 text-xs font-bold text-amber-400">
                <ShieldCheck className="h-4 w-4" />
                <span>Doble Firma Digital — Tesorería / Administración</span>
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-300">
                  Usuario Receptor
                </label>
                <input
                  type="text"
                  required
                  value={receiverUsername}
                  onChange={(e) => setReceiverUsername(e.target.value)}
                  className="w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-300">
                  PIN Receptor
                </label>
                <input
                  type="password"
                  required
                  minLength={4}
                  value={receiverPin}
                  onChange={(e) => setReceiverPin(e.target.value)}
                  placeholder="••••••"
                  className="w-full rounded border border-slate-700 bg-slate-900 px-3 py-2 text-sm tracking-widest text-white"
                />
              </div>
            </div>

            {errorMsg && (
              <div className="rounded-lg border border-red-500 bg-red-950/60 px-3 py-2 text-xs font-bold text-red-200">
                {errorMsg}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-bold text-slate-200 hover:bg-slate-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="rounded-lg bg-emerald-500 px-5 py-2 text-sm font-black text-slate-950 hover:bg-emerald-400 disabled:opacity-50"
              >
                {submitting ? 'Registrando...' : 'Confirmar Sangría'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}