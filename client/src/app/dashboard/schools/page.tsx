'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, Loader2, Plus, RefreshCw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { OnboardSchoolDialog } from '@/components/schools/OnboardSchoolDialog';
import { getErrorMessage, schoolsApi } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { LEVEL_LABELS, type School, type SubscriptionStatus } from '@/types';

const STATUS_STYLES: Record<SubscriptionStatus, string> = {
  ACTIVE: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  TRIAL: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
  SUSPENDED: 'bg-red-50 text-red-700 ring-1 ring-red-200',
};

export default function SchoolsPage() {
  const router = useRouter();
  const role = useAuthStore((s) => s.user?.role);

  const [schools, setSchools] = useState<School[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const [reloadKey, setReloadKey] = useState(0);

  const refresh = () => {
    setLoading(true);
    setReloadKey((k) => k + 1);
  };

  // Role guard: Super Admin only.
  useEffect(() => {
    if (role && role !== 'SUPER_ADMIN') router.replace('/dashboard');
  }, [role, router]);

  useEffect(() => {
    if (role !== 'SUPER_ADMIN') return;
    let cancelled = false;
    schoolsApi
      .list()
      .then((list) => {
        if (cancelled) return;
        setSchools(list);
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [role, reloadKey]);

  if (role !== 'SUPER_ADMIN') return null;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Schools</h2>
          <p className="mt-1 text-sm text-slate-500">All schools onboarded onto the platform.</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" className="h-10" onClick={refresh} disabled={loading}>
            <RefreshCw className={`size-4 ${loading ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
          <Button className="h-10 font-semibold" onClick={() => setDialogOpen(true)}>
            <Plus className="size-4" /> Onboard school
          </Button>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          <AlertCircle className="size-4 shrink-0" /> {error}
        </div>
      )}

      <Card className="overflow-hidden bg-white p-0">
        {loading && schools.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="size-4 animate-spin" /> Loading schools…
          </div>
        ) : schools.length === 0 ? (
          <div className="py-16 text-center">
            <p className="font-medium text-slate-900">No schools yet</p>
            <p className="mt-1 text-sm text-slate-500">Onboard your first school to get started.</p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>School</TableHead>
                <TableHead>Code</TableHead>
                <TableHead>Levels offered</TableHead>
                <TableHead>Subscription</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">Onboarded</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {schools.map((s) => (
                <TableRow key={s._id}>
                  <TableCell>
                    <div className="font-medium text-slate-900">{s.name}</div>
                    <div className="text-xs text-slate-500">{s.email ?? s.slug}</div>
                  </TableCell>
                  <TableCell className="font-mono text-xs">{s.code}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {s.levelsOffered.map((l) => (
                        <Badge key={l} variant="secondary">
                          {LEVEL_LABELS[l]}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge className={STATUS_STYLES[s.subscriptionStatus]}>{s.subscriptionStatus}</Badge>
                  </TableCell>
                  <TableCell>
                    <Badge className={s.isActive ? STATUS_STYLES.ACTIVE : STATUS_STYLES.SUSPENDED}>
                      {s.isActive ? 'Active' : 'Inactive'}
                    </Badge>
                  </TableCell>
                  <TableCell className="hidden text-slate-500 md:table-cell">
                    {new Date(s.createdAt).toLocaleDateString('en-KE', { dateStyle: 'medium' })}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      <OnboardSchoolDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onCreated={(school) => setSchools((prev) => [school, ...prev])}
      />
    </div>
  );
}
