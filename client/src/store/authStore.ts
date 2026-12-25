import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { AuthUser, SchoolSummary } from '@/types';

interface AuthState {
  token: string | null;
  user: AuthUser | null;
  school: SchoolSummary | null;
  hasHydrated: boolean;
  setAuth: (payload: { token: string; user: AuthUser; school: SchoolSummary | null }) => void;
  setProfile: (payload: { user: AuthUser; school: SchoolSummary | null }) => void;
  logout: () => void;
  setHasHydrated: (v: boolean) => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      token: null,
      user: null,
      school: null,
      hasHydrated: false,
      setAuth: ({ token, user, school }) => set({ token, user, school }),
      setProfile: ({ user, school }) => set({ user, school }),
      logout: () => set({ token: null, user: null, school: null }),
      setHasHydrated: (v) => set({ hasHydrated: v }),
    }),
    {
      name: 'msingipoaos-auth',
      partialize: (s) => ({ token: s.token, user: s.user, school: s.school }),
      onRehydrateStorage: () => (state) => state?.setHasHydrated(true),
    },
  ),
);
