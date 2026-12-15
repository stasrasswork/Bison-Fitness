import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  api,
  getStoredRefresh,
  refreshSession,
  setSessionLostHandler,
  storeTokens,
  type AuthResponse,
} from '../api/client';
import type { Role, User } from '../api/types';
import { getLang } from '../i18n';

export type Portal = 'client' | 'staff';

interface RegisterData {
  email: string;
  password: string;
  fullName: string;
  phone?: string;
}

interface AuthState {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string, portal?: Portal) => Promise<User>;
  register: (data: RegisterData) => Promise<User>;
  logout: () => Promise<void>;
  setUser: (user: User) => void;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const queryClient = useQueryClient();

  useEffect(() => {
    setSessionLostHandler(() => {
      setUser(null);
      queryClient.clear();
    });
  }, [queryClient]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (getStoredRefresh() && (await refreshSession())) {
        try {
          const me = await api.get<User>('/auth/me');
          if (!cancelled) setUser(me);
        } catch {
          storeTokens(null, null);
        }
      }
      if (!cancelled) setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const applyAuth = useCallback(
    (res: AuthResponse) => {
      storeTokens(res.accessToken, res.refreshToken);
      queryClient.clear();
      setUser(res.user);
      return res.user;
    },
    [queryClient],
  );

  const login = useCallback(
    async (email: string, password: string, portal?: Portal) =>
      applyAuth(await api.post<AuthResponse>('/auth/login', { email, password, portal }, false)),
    [applyAuth],
  );
  const register = useCallback(
    async (data: RegisterData) =>
      applyAuth(
        await api.post<AuthResponse>('/auth/register', { ...data, locale: getLang() }, false),
      ),
    [applyAuth],
  );
  const logout = useCallback(async () => {
    const refreshToken = getStoredRefresh();
    try {
      await api.post('/auth/logout', { refreshToken }, false);
    } catch {}
    storeTokens(null, null);
    queryClient.clear();
    setUser(null);
  }, [queryClient]);

  const value = useMemo(
    () => ({ user, loading, login, register, logout, setUser }),
    [user, loading, login, register, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

const PROTECTED_SECTIONS: { prefix: string; roles: Role[] }[] = [
  { prefix: '/cabinet', roles: ['CLIENT'] },
  { prefix: '/trainer', roles: ['TRAINER'] },
  { prefix: '/admin', roles: ['ADMIN'] },
  { prefix: '/analytics', roles: ['ADMIN', 'MANAGER'] },
  { prefix: '/settings', roles: ['MANAGER'] },
  { prefix: '/manager', roles: ['MANAGER'] },
  { prefix: '/profile', roles: ['TRAINER', 'ADMIN', 'MANAGER'] },
];

const PUBLIC_PATHS = ['/admin/login'];

export function canAccessPath(path: string, role: Role): boolean {
  const pathname = path.split(/[?#]/)[0];
  if (PUBLIC_PATHS.includes(pathname)) return false;
  const section = PROTECTED_SECTIONS.find(
    (s) => pathname === s.prefix || pathname.startsWith(s.prefix + '/'),
  );
  return !section || section.roles.includes(role);
}

export function homePathFor(role: Role): string {
  switch (role) {
    case 'CLIENT':
      return '/cabinet/memberships';
    case 'TRAINER':
      return '/trainer';
    case 'ADMIN':
    case 'MANAGER':
      return '/analytics/summary';
  }
}
