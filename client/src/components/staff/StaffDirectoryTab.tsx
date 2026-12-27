'use client';

import { useCallback, useState } from 'react';
import { Loader2, Pencil, Plus, Power, Search, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ErrorAlert, SimpleSelect } from '@/components/academics/shared';
import { useAsync } from '@/hooks/useAsync';
import { getErrorMessage, staffApi } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { ROLE_LABELS, STAFF_ROLES, type Role, type StaffMember } from '@/types';
import { StaffDialog } from './StaffDialog';

const ROLE_BADGE_STYLES: Partial<Record<Role, string>> = {
  SCHOOL_ADMIN: 'bg-[#0F172A] text-white',
  DEPUTY_HEAD: 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200',
  BURSAR: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
  CLASS_TEACHER: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  SUBJECT_TEACHER: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200',
};

export function StaffDirectoryTab() {
  const currentUser = useAuthStore((s) => s.user);

  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');

  const fetcher = useCallback(
    () =>
      staffApi.list({
        role: roleFilter === 'ALL' ? undefined : (roleFilter as Role),
        search: appliedSearch || undefined,
      }),
    [roleFilter, appliedSearch],
  );
  const { data: staff, loading, error, reload } = useAsync(fetcher);

  const [dialog, setDialog] = useState<{ open: boolean; staff: StaffMember | null }>({
    open: false,
    staff: null,
  });
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAppliedSearch(searchInput.trim());
  }

  async function toggleActive(member: StaffMember) {
    setTogglingId(member._id);
    setActionError(null);
    try {
      await staffApi.update(member._id, { isActive: !member.isActive });
      reload();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setTogglingId(null);
    }
  }

  const list = staff ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
          <form onSubmit={handleSearchSubmit} className="flex flex-1 gap-2 sm:max-w-sm">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search name, email, or phone…"
                className="h-10 bg-white pl-9"
              />
            </div>
            <Button type="submit" variant="outline" className="h-10">
              Search
            </Button>
          </form>

          <div className="w-full sm:w-48">
            <SimpleSelect
              value={roleFilter}
              onValueChange={setRoleFilter}
              options={[
                { value: 'ALL', label: 'All roles' },
                ...STAFF_ROLES.map((r) => ({ value: r, label: ROLE_LABELS[r] })),
              ]}
            />
          </div>
        </div>

        <Button
          className="h-10 self-start font-semibold lg:self-auto"
          onClick={() => setDialog({ open: true, staff: null })}
        >
          <Plus className="size-4" /> Add Staff
        </Button>
      </div>

      <ErrorAlert message={error ?? actionError} />

      <Card className="overflow-hidden bg-white p-0">
        {loading && !staff ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="size-4 animate-spin" /> Loading staff directory…
          </div>
        ) : list.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center">
            <Users className="size-8 text-slate-300" />
            <p className="font-medium text-slate-900">No staff members found</p>
            <p className="text-sm text-slate-500">
              {appliedSearch || roleFilter !== 'ALL'
                ? 'Try clearing your search or role filter.'
                : 'Add teachers, bursars, or deputy heads to get started.'}
            </p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Staff Member</TableHead>
                <TableHead>Phone</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((member) => {
                const isSelf = currentUser?.id === member._id;
                const isAdmin = member.role === 'SCHOOL_ADMIN';
                const isTeacher = member.role === 'CLASS_TEACHER' || member.role === 'SUBJECT_TEACHER';
                const isDeputy = currentUser?.role === 'DEPUTY_HEAD';
                const canToggle = isDeputy ? isTeacher : !isSelf && !isAdmin;
                const canEdit = isDeputy ? isTeacher : !isAdmin || currentUser?.role === 'SCHOOL_ADMIN';
                const isToggling = togglingId === member._id;

                return (
                  <TableRow key={member._id}>
                    <TableCell>
                      <div className="font-medium text-slate-900">
                        {member.firstName} {member.lastName}
                        {isSelf && <span className="ml-1.5 text-xs text-slate-400">(You)</span>}
                      </div>
                      <div className="text-xs text-slate-500">{member.email}</div>
                    </TableCell>
                    <TableCell className="text-slate-600">{member.phone || '—'}</TableCell>
                    <TableCell>
                      <Badge className={ROLE_BADGE_STYLES[member.role] ?? 'bg-slate-100 text-slate-700'}>
                        {ROLE_LABELS[member.role]}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <Badge
                        className={
                          member.isActive
                            ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                            : 'bg-red-50 text-red-700 ring-1 ring-red-200'
                        }
                      >
                        {member.isActive ? 'Active' : 'Inactive'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-1">
                        {canToggle && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1"
                            disabled={isToggling}
                            onClick={() => void toggleActive(member)}
                          >
                            {isToggling ? (
                              <Loader2 className="size-3.5 animate-spin" />
                            ) : (
                              <Power className="size-3.5" />
                            )}
                            {member.isActive ? 'Deactivate' : 'Activate'}
                          </Button>
                        )}
                        {canEdit && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Edit ${member.firstName}`}
                            onClick={() => setDialog({ open: true, staff: member })}
                          >
                            <Pencil className="size-4" />
                          </Button>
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

      <StaffDialog
        open={dialog.open}
        staff={dialog.staff}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        onSaved={reload}
      />
    </div>
  );
}
