'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { apiRequest } from '@/lib/api-client';
import {
  flushOfflineInvoiceQueue,
  offlineDb,
  syncReferenceDataToLocal,
} from '@/lib/offline-db';
import {
  LoginApiResponse,
  PermissionAction,
  UserSessionProfile,
} from '@/types/erp';

interface AuthContextValue {
  user: UserSessionProfile | null;
  token: string | null;
  isLoading: boolean;
  isLockedByIdle: boolean;
  isOnline: boolean;
  highContrast: boolean;
  pendingOfflineCount: number;
  login: (username: string, password: string, terminalId?: string) => Promise<void>;
  logout: () => Promise<void>;
  unlockWithPassword: (password: string) => Promise<void>;
  lockScreenNow: () => void;
  toggleHighContrast: () => void;
  hasPermission: (resource: string, action: PermissionAction) => boolean;
  triggerOfflineSync: () => Promise<{ synced: number; failed: number }>;
  refreshOfflineCount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const IDLE_TIMEOUT_SECONDS = Number(
  process.env.NEXT_PUBLIC_POS_IDLE_TIMEOUT_SECONDS ?? 300,
);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserSessionProfile | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isLockedByIdle, setIsLockedByIdle] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [highContrast, setHighContrast] = useState(false);
  const [pendingOfflineCount, setPendingOfflineCount] = useState(0);

  const refreshOfflineCount = useCallback(async () => {
    try {
      const count = await offlineDb.offlineInvoices
        .where('syncStatus')
        .anyOf(['PENDING', 'FAILED'])
        .count();
      setPendingOfflineCount(count);
    } catch {
      setPendingOfflineCount(0);
    }
  }, []);

  const triggerOfflineSync = useCallback(async () => {
    const res = await flushOfflineInvoiceQueue();
    await refreshOfflineCount();
    return { synced: res.synced, failed: res.failed };
  }, [refreshOfflineCount]);

  // Restaurar sesión y preferencia de alto contraste al montar
  useEffect(() => {
    if (typeof window === 'undefined') return;

    setIsOnline(navigator.onLine);
    const savedContrast = localStorage.getItem('nohemi_high_contrast') === 'true';
    setHighContrast(savedContrast);
    document.documentElement.dataset.contrast = savedContrast ? 'high' : 'normal';

    const savedToken = localStorage.getItem('nohemi_access_token');
    const savedProfile = localStorage.getItem('nohemi_user_profile');

    if (savedToken && savedProfile) {
      setToken(savedToken);
      try {
        setUser(JSON.parse(savedProfile) as UserSessionProfile);
      } catch {
        localStorage.removeItem('nohemi_user_profile');
      }

      // Validar perfil fresco si hay conectividad
      apiRequest<UserSessionProfile>('/auth/me', { token: savedToken })
        .then((fresh) => {
          setUser(fresh);
          localStorage.setItem('nohemi_user_profile', JSON.stringify(fresh));
        })
        .catch(() => {
          // Si está offline, conserva la sesión cacheada para contingencia POS
        })
        .finally(() => setIsLoading(false));
    } else {
      setIsLoading(false);
    }

    void refreshOfflineCount();
  }, [refreshOfflineCount]);

  // Escuchar cambios de conectividad online/offline y evento de expiración Redis
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleOnline = () => {
      setIsOnline(true);
      void triggerOfflineSync().catch(() => {});
    };
    const handleOffline = () => setIsOnline(false);
    const handleIdleExpired = () => setIsLockedByIdle(true);

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('nohemi:session-idle-expired', handleIdleExpired);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('nohemi:session-idle-expired', handleIdleExpired);
    };
  }, [triggerOfflineSync]);

  // Temporizador de bloqueo automático por inactividad POS (RNF-03: 3-5 min)
  useEffect(() => {
    if (!user || isLockedByIdle) return;

    let timer: ReturnType<typeof setTimeout>;
    const resetTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        setIsLockedByIdle(true);
      }, IDLE_TIMEOUT_SECONDS * 1000);
    };

    const events = ['keydown', 'mousedown', 'touchstart', 'mousemove'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      clearTimeout(timer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [user, isLockedByIdle]);

  const login = useCallback(
    async (username: string, password: string, terminalId?: string) => {
      const loginRes = await apiRequest<LoginApiResponse>('/auth/login', {
        method: 'POST',
        body: { username, password, terminalId },
      });

      localStorage.setItem('nohemi_access_token', loginRes.accessToken);
      setToken(loginRes.accessToken);

      const profile = await apiRequest<UserSessionProfile>('/auth/me', {
        token: loginRes.accessToken,
      });

      localStorage.setItem('nohemi_user_profile', JSON.stringify(profile));
      setUser(profile);
      setIsLockedByIdle(false);

      // Precargar catálogo y clientes en IndexedDB para garantizar operación offline (RNF-02)
      void syncReferenceDataToLocal().catch(() => {});
      void refreshOfflineCount();
    },
    [refreshOfflineCount],
  );

  const unlockWithPassword = useCallback(
    async (password: string) => {
      if (!user) return;
      await login(user.username, password, user.terminalId);
    },
    [login, user],
  );

  const logout = useCallback(async () => {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // Si el backend no responde, igualmente limpiamos sesión local
    }
    localStorage.removeItem('nohemi_access_token');
    localStorage.removeItem('nohemi_user_profile');
    setToken(null);
    setUser(null);
    setIsLockedByIdle(false);
  }, []);

  const lockScreenNow = useCallback(() => {
    setIsLockedByIdle(true);
  }, []);

  const toggleHighContrast = useCallback(() => {
    setHighContrast((prev) => {
      const next = !prev;
      localStorage.setItem('nohemi_high_contrast', String(next));
      document.documentElement.dataset.contrast = next ? 'high' : 'normal';
      return next;
    });
  }, []);

  const hasPermission = useCallback(
    (resource: string, action: PermissionAction): boolean => {
      if (!user) return false;
      return user.permissions.some(
        (p) => p.resource === resource && p.action === action,
      );
    },
    [user],
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        isLockedByIdle,
        isOnline,
        highContrast,
        pendingOfflineCount,
        login,
        logout,
        unlockWithPassword,
        lockScreenNow,
        toggleHighContrast,
        hasPermission,
        triggerOfflineSync,
        refreshOfflineCount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth debe utilizarse dentro de AuthProvider.');
  }
  return ctx;
}