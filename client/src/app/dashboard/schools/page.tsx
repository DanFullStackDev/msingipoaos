'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Ban,
  CheckCircle2,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { ConfirmDialog } from '@/components/academics/shared';
import { EditSchoolDialog } from '@/components/schools/EditSchoolDialog';
import { OnboardSchoolDialog } from '@/components/schools/OnboardSchoolDialog';
import { ResetAdminPasswordDialog } from '@/components/schools/ResetAdminPasswordDialog';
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
  const [editingSchool, setEditingSchool] = useState<School | null>(null);
  const [resettingSchool, setResettingSchool] = useState<School | null>(null);
  const [suspendingSchool, setSuspendingSchool] = useState<School | null>(null);
  const [activatingSchool, setActivatingSchool] = useState<School | null>(null);

  const [reloadKey, setReloadKey] = useState(0);

  const refresh = () => {
    setLoading(true);
    setReloadKey((k) => k + 1);
  };

  const replaceSchool = (updated: School) => {
    setSchools((prev) => prev.map((item) => (item._id === updated._id ? updated : item)));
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
    <div className="mx-auto max-w-7xl space-y-6">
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
                <TableHead className="hidden lg:table-cell">Primary Admin</TableHead>
                <TableHead>Levels offered</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden xl:table-cell">Onboarded</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {schools.map((s) => {
                const isSuspended = !s.isActive || s.subscriptionStatus === 'SUSPENDED';
                const primaryAdmin = s.admins?.[0] ?? null;
                return (
                  <TableRow key={s._id}>
                    <TableCell>
                      <div className="font-medium text-slate-900">{s.name}</div>
                      <div className="text-xs text-slate-500">{s.email ?? s.slug}</div>
                      {isSuspended && s.suspensionReason && (
                        <div className="mt-0.5 text-xs text-red-600">Reason: {s.suspensionReason}</div>
                      )}
                    </TableCell>
                    <TableCell className="font-mono text-xs">{s.code}</TableCell>
                    <TableCell className="hidden lg:table-cell">
                      {primaryAdmin ? (
                        <div>
                          <div className="text-sm font-medium text-slate-800">
                            {primaryAdmin.firstName} {primaryAdmin.lastName}
                          </div>
                          <div className="text-xs text-slate-500">{primaryAdmin.email}</div>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">No admin</span>
                      )}
                    </TableCell>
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
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge className={STATUS_STYLES[s.subscriptionStatus]}>{s.subscriptionStatus}</Badge>
                        {!s.isActive && s.subscriptionStatus !== 'SUSPENDED' && (
                          <Badge className={STATUS_STYLES.SUSPENDED}>Inactive</Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="hidden text-xs text-slate-500 xl:table-cell">
                      {new Date(s.createdAt).toLocaleDateString('en-KE', { dateStyle: 'medium' })}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          title="Edit school"
                          aria-label={`Edit ${s.name}`}
                          onClick={() => setEditingSchool(s)}
                        >
                          <Pencil className="size-4 text-slate-600" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          title="Reset School Admin password"
                          aria-label={`Reset admin password for ${s.name}`}
                          disabled={!s.admins || s.admins.length === 0}
                          onClick={() => setResettingSchool(s)}
                        >
                          <KeyRound className="size-4 text-slate-600" />
                        </Button>
                        {isSuspended ? (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1 border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                            onClick={() => setActivatingSchool(s)}
                          >
                            <CheckCircle2 className="size-3.5" />
                            <span className="hidden sm:inline">Reactivate</span>
                          </Button>
                        ) : (
                          <>
                            {s.subscriptionStatus === 'TRIAL' && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-8 gap-1 border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                                onClick={() => setActivatingSchool(s)}
                              >
                                <CheckCircle2 className="size-3.5" />
                                <span className="hidden sm:inline">Activate</span>
                              </Button>
                            )}
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 gap-1 border-red-200 text-red-700 hover:bg-red-50"
                              onClick={() => setSuspendingSchool(s)}
                            >
                              <Ban className="size-3.5" />
                              <span className="hidden sm:inline">Suspend</span>
                            </Button>
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Card>

      <OnboardSchoolDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onCreated={(school) => setSchools((prev) => [school, ...prev])}
      />

      <EditSchoolDialog
        school={editingSchool}
        open={Boolean(editingSchool)}
        onOpenChange={(open) => {
          if (!open) setEditingSchool(null);
        }}
        onUpdated={replaceSchool}
      />

      <ResetAdminPasswordDialog
        school={resettingSchool}
        open={Boolean(resettingSchool)}
        onOpenChange={(open) => {
          if (!open) setResettingSchool(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(suspendingSchool)}
        onOpenChange={(open) => {
          if (!open) setSuspendingSchool(null);
        }}
        title={suspendingSchool ? `Suspend ${suspendingSchool.name}?` : 'Suspend school?'}
        description="All staff, teachers, bursars, and parents at this school will immediately lose access and be signed out."
        confirmLabel="Suspend school"
        confirmVariant="destructive"
        reasonLabel="Suspension reason"
        reasonPlaceholder="e.g., Overdue subscription renewal or administrative hold"
        onConfirm={async (reason) => {
          if (!suspendingSchool) return;
          const updated = await schoolsApi.updateStatus(suspendingSchool._id, {
            subscriptionStatus: 'SUSPENDED',
            isActive: false,
            suspensionReason: reason ?? null,
          });
          replaceSchool(updated);
        }}
      />

      <ConfirmDialog
        open={Boolean(activatingSchool)}
        onOpenChange={(open) => {
          if (!open) setActivatingSchool(null);
        }}
        title={
          activatingSchool
            ? `${activatingSchool.subscriptionStatus === 'SUSPENDED' || !activatingSchool.isActive ? 'Reactivate' : 'Activate'} ${activatingSchool.name}?`
            : 'Activate school?'
        }
        description="This will set the school subscription status to ACTIVE and restore full access for all users."
        confirmLabel="Activate school"
        confirmVariant="default"
        onConfirm={async () => {
          if (!activatingSchool) return;
          const updated = await schoolsApi.updateStatus(activatingSchool._id, {
            subscriptionStatus: 'ACTIVE',
            isActive: true,
          });
          replaceSchool(updated);
        }}
      />
    </div>
  );
}
