'use client';

import { Suspense, useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { Sidebar } from '@/components/layout/Sidebar';
import { Topbar } from '@/components/layout/Topbar';
import { academicsApi, authApi } from '@/lib/api';
import { useAcademicStore } from '@/store/academicStore';
import { useAuthStore } from '@/store/authStore';
import type { Role } from '@/types';

const ACADEMIC_ROLES: Role[] = ['SCHOOL_ADMIN', 'DEPUTY_HEAD', 'BURSAR', 'CLASS_TEACHER', 'SUBJECT_TEACHER'];

function DashboardShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { token, user, hasHydrated, setProfile } = useAuthStore();
  const mustChangePassword = Boolean(user?.mustChangePassword);
  const isChangePasswordRoute = pathname === '/dashboard/change-password';

  // Auth guard
  useEffect(() => {
    if (hasHydrated && !token) router.replace('/login');
  }, [hasHydrated, token, router]);

  // Force temporary-password users onto /dashboard/change-password.
  useEffect(() => {
    if (hasHydrated && token && mustChangePassword && !isChangePasswordRoute) {
      router.replace('/dashboard/change-password');
    }
  }, [hasHydrated, token, mustChangePassword, isChangePasswordRoute, router]);

  // Refresh profile + school context once per mount (401s are handled by the API client).
  useEffect(() => {
    if (!hasHydrated || !token) return;
    authApi
      .me()
      .then(setProfile)
      .catch(() => undefined);
  }, [hasHydrated, token, setProfile]);

  // Active academic year/term for school staff (shown in the navbar).
  const role = user?.role;
  useEffect(() => {
    if (!hasHydrated || !token || !role || !ACADEMIC_ROLES.includes(role) || mustChangePassword) return;
    academicsApi
      .current()
      .then((c) => useAcademicStore.getState().setCurrent(c))
      .catch(() => undefined);
  }, [hasHydrated, token, role, mustChangePassword]);

  const isReady = hasHydrated && Boolean(token) && Boolean(user);
  const blockedForPasswordChange = mustChangePassword && !isChangePasswordRoute;

  if (!isReady || blockedForPasswordChange) {
    return (
      <>
        <div className="flex min-h-screen items-center justify-center">
          <Loader2 className="size-6 animate-spin text-primary" />
        </div>
        {/* Keep child route segments rendered so Next.js 16 instant-navigation validation does not drop them. */}
        <div className="hidden" aria-hidden>
          {children}
        </div>
      </>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-slate-50">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center">
          <Loader2 className="size-6 animate-spin text-primary" />
        </div>
      }
    >
      <DashboardShell>{children}</DashboardShell>
    </Suspense>
  );
}
