'use client';

import { useRouter } from 'next/navigation';
import { LogOut, Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ROLE_LABELS } from '@/types';
import { useAuthStore } from '@/store/authStore';
import { useUiStore } from '@/store/uiStore';

export function Topbar() {
  const router = useRouter();
  const { user, school, logout } = useAuthStore();
  const { sidebarCollapsed, toggleSidebarCollapsed, setMobileSidebarOpen } = useUiStore();

  const title = school?.name ?? 'MsingiPoaOS Platform';

  function handleLogout() {
    logout();
    router.replace('/login');
  }

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-4 sm:px-6">
      <Button
        variant="ghost"
        size="icon"
        className="lg:hidden"
        onClick={() => setMobileSidebarOpen(true)}
        aria-label="Open menu"
      >
        <Menu className="size-5" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="hidden lg:inline-flex"
        onClick={toggleSidebarCollapsed}
        aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
      >
        {sidebarCollapsed ? <PanelLeftOpen className="size-5" /> : <PanelLeftClose className="size-5" />}
      </Button>

      <div className="min-w-0 flex-1">
        <h1 className="truncate text-base font-semibold text-slate-900">{title}</h1>
        {school && <p className="hidden truncate text-xs text-slate-500 sm:block">Code: {school.code}</p>}
      </div>

      <div className="flex items-center gap-3">
        {user && (
          <div className="hidden text-right sm:block">
            <p className="text-sm font-medium leading-tight text-slate-900">
              {user.firstName} {user.lastName}
            </p>
            <p className="max-w-48 truncate text-xs text-slate-500">{user.email}</p>
          </div>
        )}
        {user && (
          <Badge className="bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">{ROLE_LABELS[user.role]}</Badge>
        )}
        <Button variant="outline" size="sm" onClick={handleLogout} className="h-9 gap-1.5">
          <LogOut className="size-4" />
          <span className="hidden sm:inline">Logout</span>
        </Button>
      </div>
    </header>
  );
}
