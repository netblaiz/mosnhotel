import { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';
import * as api from './api';

interface AuthContextValue {
  user: api.Me | null;
  status: 'loading' | 'authenticated' | 'unauthenticated';
  login: (tenantSlug: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  /** True if the signed-in user holds every listed permission. */
  can: (...permissions: string[]) => boolean;
  /** True if this hotel has switched on the given optional module. */
  hasModule: (moduleKey: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<api.Me | null>(null);
  const [status, setStatus] = useState<AuthContextValue['status']>('loading');

  // On a hard refresh the in-memory access token is gone, but the httpOnly
  // refresh cookie may still be valid: restore the session silently.
  useEffect(() => {
    (async () => {
      const refreshed = await api.refreshAccessToken();
      if (!refreshed) {
        setStatus('unauthenticated');
        return;
      }
      try {
        setUser(await api.me());
        setStatus('authenticated');
      } catch {
        api.setAccessToken(null);
        setStatus('unauthenticated');
      }
    })();
  }, []);

  const login = useCallback(async (tenantSlug: string, email: string, password: string) => {
    const result = await api.login(tenantSlug, email, password);
    api.setAccessToken(result.accessToken);
    setUser(await api.me());
    setStatus('authenticated');
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      api.setAccessToken(null);
      setUser(null);
      setStatus('unauthenticated');
    }
  }, []);

  const can = useCallback(
    (...permissions: string[]) => !!user && permissions.every((p) => user.permissions.includes(p)),
    [user],
  );

  const hasModule = useCallback((moduleKey: string) => !!user && user.modules.includes(moduleKey), [user]);

  return <AuthContext.Provider value={{ user, status, login, logout, can, hasModule }}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}