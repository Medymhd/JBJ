import { createContext, useContext, useMemo } from 'react';
import type { ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from './api';
import type { Profile } from './types';

const ME_KEY = ['auth', 'me'] as const;

async function fetchMe(): Promise<Profile | null> {
  const { data, error, response } = await api.GET('/api/auth/me');
  // 401 (no session) and 403 (session for a member who is no longer active)
  // both mean "not signed in" as far as the screens are concerned.
  if (response.status === 401 || response.status === 403) return null;
  if (error !== undefined || !data) throw error ?? new Error('Could not load your session.');
  return data;
}

interface AuthContextValue {
  user: Profile | null;
  isLoading: boolean;
  setUser: (user: Profile | null) => void;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ME_KEY, queryFn: fetchMe, retry: false, staleTime: 60_000 });

  const value = useMemo<AuthContextValue>(
    () => ({
      user: me.data ?? null,
      isLoading: me.isLoading,
      setUser: (user) => queryClient.setQueryData(ME_KEY, user),
      signOut: async () => {
        await api.POST('/api/auth/logout').catch(() => undefined);
        // Drop every cached screen so the next member on this device sees none of it.
        queryClient.removeQueries({ predicate: (query) => query.queryKey[0] !== 'auth' });
        queryClient.setQueryData(ME_KEY, null);
      }
    }),
    [me.data, me.isLoading, queryClient]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider.');
  return context;
}
