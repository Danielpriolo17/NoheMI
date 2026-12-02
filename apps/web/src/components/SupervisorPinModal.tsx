'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ShieldAlert, X } from 'lucide-react';
import { apiRequest, ApiError } from '@/lib/api-client';
import {
  OverrideActionCode,
  SupervisorOverrideResponse,
} from '@/types/erp';

interface SupervisorPinModalProps {
  isOpen: boolean;
  actionCode: OverrideActionCode;
  actionTitle: string;
  referenceType: string;
  referenceId: string;
  onClose: () => void;
  onApproved: (res: SupervisorOverrideResponse) => void;
}

export function SupervisorPinModal({
  isOpen,
  actionCode,
  actionTitle,
  referenceType,
  referenceId,
  onClose,
  onApproved,
}: SupervisorPinModalProps) {
  const [supervisorUsername, setSupervisorUsername] = useState('admin');
  const [supervisorPin, setSupervisorPin] = useState('');
  const [reason, setReason] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const pinInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setSupervisorPin('');
    setReason('');
    setErrorMsg(null);
    setTimeout(() => pinInputRef.current?.focus(), 60);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSubmitting(true);

    try {
      const response = await apiRequest<SupervisorOverrideResponse>(
        '/auth/supervisor-override',
        {
          method: 'POST',
          body: {
            supervisorUsername,
            supervisorPin,
            actionCode,
            reason: reason.trim() || `Autorización en sitio: ${actionTitle}`,
            referenceType,
            referenceId,
          },
        },
      );
      onApproved(response);
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : 'No se pudo validar el PIN del supervisor.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Autorización de Supervisor"
    >
      <div className="w-full max-w-md rounded-xl border-2 border-amber-500 bg-slate-900 p-6 text-white shadow-2xl">
        <div className="mb-4 flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-amber-500/20 p-2 text-amber-400">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold">Autorización de Supervisor</h2>
              <p className="text-xs text-amber-300">{actionTitle}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            aria-label="Cerrar (Esc)"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mb-4 rounded bg-slate-800 px-3 py-2 text-xs text-slate-300">
          La sesión del operador actual permanece activa. Ingrese credencial y PIN
          dinámico del supervisor (validez 60s, uso único).
        </p>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-300">
              Usuario Supervisor
            </label>
            <input
              type="text"
              required
              value={supervisorUsername}
              onChange={(e) => setSupervisorUsername(e.target.value)}
              className="w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-300">
              PIN Dinámico
            </label>
            <input
              ref={pinInputRef}
              type="password"
              required
              minLength={4}
              value={supervisorPin}
              onChange={(e) => setSupervisorPin(e.target.value)}
              placeholder="••••••"
              className="w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-lg tracking-widest text-white focus:border-amber-400 focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold uppercase text-slate-300">
              Motivo de Excepción (Auditable)
            </label>
            <input
              type="text"
              required
              minLength={5}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Ej. Aprobación comercial cliente constructora"
              className="w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2 text-sm text-white focus:border-amber-400 focus:outline-none"
            />
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-red-500 bg-red-950/60 px-3 py-2 text-xs font-semibold text-red-200">
              {errorMsg}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-600 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800"
            >
              Cancelar (Esc)
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-amber-500 px-5 py-2 text-sm font-bold text-slate-950 hover:bg-amber-400 disabled:opacity-50"
            >
              {submitting ? 'Validando...' : 'Autorizar (Enter)'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}