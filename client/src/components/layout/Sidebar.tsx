'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { GraduationCap, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { navForRole } from '@/lib/nav';
import { useAuthStore } from '@/store/authStore';
import { useUiStore } from '@/store/uiStore';

export function Sidebar() {
  const pathname = usePathname();
  const role = useAuthStore((s) => s.user?.role);
  const { sidebarCollapsed, mobileSidebarOpen, setMobileSidebarOpen } = useUiStore();
  const items = role ? navForRole(role) : [];

  const isActive = (href: string) =>
    href === '/dashboard' ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <>
      {/* Mobile backdrop */}
      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/50 lg:hidden"
          onClick={() => setMobileSidebarOpen(false)}
          aria-hidden
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 flex w-64 flex-col bg-[#0F172A] text-slate-300 transition-transform duration-200',
          'lg:static lg:translate-x-0 lg:transition-[width]',
          mobileSidebarOpen ? 'translate-x-0' : '-translate-x-full',
          sidebarCollapsed ? 'lg:w-[72px]' : 'lg:w-64',
        )}
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-800 px-4">
          <Link href="/dashboard" className="flex items-center gap-2.5 overflow-hidden">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <GraduationCap className="size-5" />
            </span>
            <span
              className={cn(
                'whitespace-nowrap text-lg font-semibold tracking-tight text-white',
                sidebarCollapsed && 'lg:hidden',
              )}
            >
              Msingi<span className="text-primary">Poa</span>OS
            </span>
          </Link>
          <button
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white lg:hidden"
            onClick={() => setMobileSidebarOpen(false)}
            aria-label="Close menu"
          >
            <X className="size-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3">
          {items.map(({ label, href, icon: Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setMobileSidebarOpen(false)}
                title={sidebarCollapsed ? label : undefined}
                className={cn(
                  'flex h-11 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors',
                  active
                    ? 'bg-primary/15 text-primary'
                    : 'text-slate-400 hover:bg-slate-800 hover:text-white',
                  sidebarCollapsed && 'lg:justify-center lg:px-0',
                )}
              >
                <Icon className="size-5 shrink-0" />
                <span className={cn(sidebarCollapsed && 'lg:hidden')}>{label}</span>
              </Link>
            );
          })}
        </nav>
      </aside>
    </>
  );
}
