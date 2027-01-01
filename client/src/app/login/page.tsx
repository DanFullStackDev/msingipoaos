'use client';

import { Suspense, useEffect, useState, useSyncExternalStore } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import axios from 'axios';
import { z } from 'zod';
import {
  AlertCircle,
  BookOpenCheck,
  GraduationCap,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { authApi, getErrorMessage, SUSPENSION_REASON_STORAGE_KEY } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';

const loginSchema = z.object({
  email: z.string().trim().min(1, 'Email is required').email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

function Brand({ light = false }: { light?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex size-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
        <GraduationCap className="size-6" />
      </div>
      <span className={`text-xl font-semibold tracking-tight ${light ? 'text-white' : 'text-slate-900'}`}>
        Msingi<span className="text-primary">Poa</span>OS
      </span>
    </div>
  );
}

const subscribeNoop = () => () => {};
const getServerSuspensionReason = () => null;
function getClientSuspensionReason(): string | null {
  try {
    return window.sessionStorage.getItem(SUSPENSION_REASON_STORAGE_KEY);
  } catch {
    return null;
  }
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { token, user, hasHydrated, setAuth } = useAuthStore();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const isSuspendedQuery = params.get('suspended') === '1';
  const storedSuspensionReason = useSyncExternalStore(
    subscribeNoop,
    isSuspendedQuery ? getClientSuspensionReason : getServerSuspensionReason,
    getServerSuspensionReason,
  );
  const [suspendedNotice, setSuspendedNotice] = useState<{ active: boolean; reason: string | null }>({
    active: isSuspendedQuery,
    reason: null,
  });
  const [error, setError] = useState<string | null>(
    !isSuspendedQuery && params.get('expired') ? 'Your session has expired. Please sign in again.' : null,
  );
  const [loading, setLoading] = useState(false);

  const displayedSuspensionReason =
    suspendedNotice.reason ?? (suspendedNotice.active && isSuspendedQuery ? storedSuspensionReason : null);

  useEffect(() => {
    if (hasHydrated && token) {
      router.replace(user?.mustChangePassword ? '/dashboard/change-password' : '/dashboard');
    }
  }, [hasHydrated, token, user?.mustChangePassword, router]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuspendedNotice({ active: false, reason: null });
    try {
      window.sessionStorage.removeItem(SUSPENSION_REASON_STORAGE_KEY);
    } catch {
      // Ignore storage access errors.
    }

    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors;
      setFieldErrors({ email: flat.email?.[0], password: flat.password?.[0] });
      return;
    }
    setFieldErrors({});

    setLoading(true);
    try {
      const data = await authApi.login(parsed.data.email, parsed.data.password);
      setAuth(data);
      router.replace(data.user.mustChangePassword ? '/dashboard/change-password' : '/dashboard');
    } catch (err) {
      if (axios.isAxiosError(err)) {
        const body = err.response?.data as { code?: string; suspensionReason?: string | null } | undefined;
        if (body?.code === 'SCHOOL_SUSPENDED') {
          setSuspendedNotice({ active: true, reason: body.suspensionReason ?? null });
          setLoading(false);
          return;
        }
      }
      setError(getErrorMessage(err, 'Unable to sign in. Please try again.'));
      setLoading(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5" noValidate>
      {suspendedNotice.active && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
        >
          <ShieldAlert className="mt-0.5 size-5 shrink-0 text-red-600" />
          <div className="space-y-1">
            <p className="font-semibold text-red-900">School Account Suspended</p>
            <p className="text-red-700">
              Your school&apos;s access to MsingiPoaOS is currently paused. Please contact your school director or
              MsingiPoaOS support for assistance.
            </p>
            {displayedSuspensionReason && (
              <p className="rounded bg-red-100/80 px-2 py-1 text-xs font-medium text-red-900">
                Reason: {displayedSuspensionReason}
              </p>
            )}
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      <div className="space-y-2">
        <Label htmlFor="email">Email address</Label>
        <Input
          id="email"
          type="email"
          autoComplete="username"
          placeholder="you@school.ac.ke"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-invalid={!!fieldErrors.email}
          className="h-11"
        />
        {fieldErrors.email && <p className="text-xs text-red-600">{fieldErrors.email}</p>}
      </div>

      <div className="space-y-2">
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          placeholder="••••••••"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          aria-invalid={!!fieldErrors.password}
          className="h-11"
        />
        {fieldErrors.password && <p className="text-xs text-red-600">{fieldErrors.password}</p>}
      </div>

      <Button type="submit" disabled={loading} className="h-11 w-full text-sm font-semibold">
        {loading && <Loader2 className="size-4 animate-spin" />}
        {loading ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  );
}

export default function LoginPage() {
  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      {/* Brand panel */}
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-[#0F172A] p-12 text-slate-200 lg:flex">
        <div className="pointer-events-none absolute -top-24 -right-24 size-96 rounded-full bg-emerald-500/10 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 -left-16 size-96 rounded-full bg-emerald-500/10 blur-3xl" />
        <Brand light />

        <div className="relative space-y-8">
          <h1 className="max-w-md text-4xl font-semibold leading-tight tracking-tight text-white">
            Run your school on the <span className="text-primary">Competency-Based</span> curriculum.
          </h1>
          <ul className="space-y-4 text-sm">
            {[
              { icon: BookOpenCheck, text: 'CBE assessment from PP1 to Grade 9 — EE, ME, AE, BE rubrics.' },
              { icon: Wallet, text: 'Fee structures, term invoices, M-Pesa/Bank fee tracking and official receipts.' },
              { icon: ShieldCheck, text: 'Every school’s data is isolated and securely separated.' },
            ].map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-start gap-3">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/5 text-primary">
                  <Icon className="size-4" />
                </span>
                <span className="pt-1 text-slate-300">{text}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-slate-500">© MsingiPoaOS. Built for Kenyan schools.</p>
      </aside>

      {/* Form panel */}
      <main className="flex items-center justify-center bg-white px-6 py-12">
        <div className="w-full max-w-sm space-y-8">
          <div className="lg:hidden">
            <Brand />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Welcome back</h2>
            <p className="text-sm text-slate-500">Sign in to your MsingiPoaOS account to continue.</p>
          </div>
          <Suspense fallback={null}>
            <LoginForm />
          </Suspense>
        </div>
      </main>
    </div>
  );
}
