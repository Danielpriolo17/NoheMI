'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  BarChart3,
  Contrast,
  Lock,
  LogOut,
  RefreshCw,
  ShoppingCart,
  Truck,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api-client';

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    isLoading,
    isLockedByIdle,
    isOnline,
    highContrast,
    pendingOfflineCount,
    logout,
    lockScreenNow,
    unlockWithPassword,
    toggleHighContrast,
    triggerOfflineSync,
  } = useAuth();

  const [unlockPass, setUnlockPass] = useState('');
  const [unlockErr, setUnlockErr] = useState<string | null>(null);
  const [syncing, setSyncing] = useState(false);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 text-white">
        <p className="text-lg font-semibold">Cargando NoheMI ERP...</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-slate-950 text-white">
        <p className="text-lg font-semibold">Sesión no iniciada</p>
        <button
          type="button"
          onClick={() => router.push('/login')}
          className="rounded-lg bg-amber-500 px-5 py-2.5 font-bold text-slate-950 hover:bg-amber-400"
        >
          Ir al Inicio de Sesión
        </button>
      </div>
    );
  }

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockErr(null);
    try {
      await unlockWithPassword(unlockPass);
      setUnlockPass('');
    } catch (err: unknown) {
      setUnlockErr(
        err instanceof ApiError ? err.message : 'Contraseña incorrecta.',
      );
    }
  };

  const handleManualSync = async () => {
    setSyncing(true);
    try {
      await triggerOfflineSync();
    } finally {
      setSyncing(false);
    }
  };

  const navItems = [
    { href: '/pos', label: 'POS Caja (Teclado)', icon: ShoppingCart },
    { href: '/yard', label: 'Patio / Portería QR', icon: Truck },
    { href: '/dashboard', label: 'BI & Auditoría', icon: BarChart3 },
  ];

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="sticky top-0 z-30 border-b-2 border-slate-800 bg-slate-900 px-4 py-2.5">
        <div className="mx-auto flex max-w-[1600px] flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4">
            <span className="rounded bg-amber-500 px-2.5 py-1 text-sm font-black tracking-wide text-slate-950">
              NoheMI ERP
            </span>

            <nav className="flex items-center gap-1.5">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = pathname.startsWith(item.href);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-bold transition ${
                      active
                        ? 'bg-amber-500 text-slate-950'
                        : 'text-slate-200 hover:bg-slate-800'
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                    <span>{item.label}</span>
                  </Link>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {/* Estado de Red + Cola Offline (RNF-02 / CB-01) */}
            <div
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-bold ${
                isOnline
                  ? 'border-emerald-600 bg-emerald-950/60 text-emerald-300'
                  : 'border-red-500 bg-red-950 text-red-200'
              }`}
            >
              {isOnline ? (
                <Wifi className="h-4 w-4" />
              ) : (
                <WifiOff className="h-4 w-4" />
              )}
              <span>{isOnline ? 'EN LÍNEA' : 'CONTINGENCIA OFFLINE'}</span>
            </div>

            {pendingOfflineCount > 0 && (
              <button
                type="button"
                onClick={handleManualSync}
                disabled={!isOnline || syncing}
                className="flex items-center gap-1.5 rounded-lg bg-amber-500 px-2.5 py-1 text-xs font-black text-slate-950 hover:bg-amber-400 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                <span>Sincronizar ({pendingOfflineCount})</span>
              </button>
            )}

            {/* Toggle Alto Contraste Ferretero (RNF-05) */}
            <button
              type="button"
              onClick={toggleHighContrast}
              title="Alternar modo Alto Contraste para bodega/patio"
              className={`flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-bold ${
                highContrast
                  ? 'border-yellow-300 bg-yellow-400 text-black'
                  : 'border-slate-700 bg-slate-800 text-slate-200 hover:bg-slate-700'
              }`}
            >
              <Contrast className="h-4 w-4" />
              <span className="hidden sm:inline">Contraste</span>
            </button>

            <div className="hidden border-l border-slate-700 pl-3 text-right md:block">
              <p className="text-xs font-bold text-white">{user.fullName}</p>
              <p className="text-[11px] font-semibold text-amber-400">
                {user.roleCode}
              </p>
            </div>

            <button
              type="button"
              onClick={lockScreenNow}
              title="Bloquear estación (RNF-03)"
              className="rounded-lg border border-slate-700 bg-slate-800 p-2 text-slate-200 hover:bg-slate-700"
            >
              <Lock className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={async () => {
                await logout();
                router.push('/login');
              }}
              title="Cerrar sesión"
              className="rounded-lg border border-red-800 bg-red-950/60 p-2 text-red-300 hover:bg-red-900"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1600px] p-4">{children}</main>

      {/* Overlay de bloqueo automático por inactividad (RNF-03) */}
      {isLockedByIdle && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
          <div className="w-full max-w-sm rounded-xl border-2 border-amber-500 bg-slate-900 p-6 text-center shadow-2xl">
            <Lock className="mx-auto mb-3 h-10 w-10 text-amber-400" />
            <h2 className="text-xl font-black text-white">Terminal Bloqueada</h2>
            <p className="mt-1 text-xs text-slate-300">
              Bloqueo de seguridad por inactividad (RNF-03). Ingrese la contraseña de{' '}
              <strong>{user.username}</strong> para continuar.
            </p>
            <form onSubmit={handleUnlock} className="mt-4 space-y-3 text-left">
              <input
                type="password"
                autoFocus
                required
                value={unlockPass}
                onChange={(e) => setUnlockPass(e.target.value)}
                placeholder="Contraseña del operador"
                className="w-full rounded-lg border border-slate-600 bg-slate-950 px-3 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
              />
              {unlockErr && (
                <p className="text-xs font-semibold text-red-400">{unlockErr}</p>
              )}
              <button
                type="submit"
                className="w-full rounded-lg bg-amber-500 py-2.5 text-sm font-black text-slate-950 hover:bg-amber-400"
              >
                Desbloquear Terminal
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}