'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { HardHat, KeyRound, User } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { ApiError } from '@/lib/api-client';

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();

  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setLoading(true);

    try {
      await login(username, password);
      router.push('/pos');
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : 'Error inesperado al iniciar sesión.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 p-4">
      <div className="w-full max-w-md rounded-2xl border-2 border-slate-800 bg-slate-900 p-8 shadow-2xl">
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="mb-3 rounded-2xl bg-amber-500 p-3 text-slate-950">
            <HardHat className="h-9 w-9" />
          </div>
          <h1 className="text-2xl font-black tracking-tight text-white">
            NoheMI ERP & POS
          </h1>
          <p className="mt-1 text-xs font-medium text-slate-400">
            Ferretería y Centro de Materiales de Construcción
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-slate-300">
              Usuario Operativo
            </label>
            <div className="relative">
              <User className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                type="text"
                autoFocus
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin o cajero1"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 text-sm font-semibold text-white focus:border-amber-400 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-bold uppercase text-slate-300">
              Contraseña
            </label>
            <div className="relative">
              <KeyRound className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••••••"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 py-2.5 pl-10 pr-3 text-sm font-semibold text-white focus:border-amber-400 focus:outline-none"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="rounded-lg border border-red-500 bg-red-950/60 px-3 py-2 text-xs font-bold text-red-200">
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-amber-500 py-3 text-sm font-black uppercase tracking-wider text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
          >
            {loading ? 'Autenticando...' : 'Ingresar al Sistema (Enter)'}
          </button>
        </form>

        <div className="mt-6 rounded-lg border border-slate-800 bg-slate-950 p-3 text-[11px] text-slate-400">
          <p className="font-bold text-slate-300">Credenciales de desarrollo (Seed):</p>
          <p>Gerencia: <code className="text-amber-400">admin</code> / <code className="text-amber-400">NohemiAdmin2026*</code> (PIN: 987654)</p>
          <p>Cajero: <code className="text-amber-400">cajero1</code> / <code className="text-amber-400">Cajero2026*</code></p>
        </div>
      </div>
    </div>
  );
}