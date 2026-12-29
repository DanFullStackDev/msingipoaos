'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Eye,
  GraduationCap,
  Loader2,
  Plus,
  Search,
  Users,
  X,
} from 'lucide-react';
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
import { AdmitStudentDialog } from '@/components/students/AdmitStudentDialog';
import { PromoteStudentsDialog } from '@/components/students/PromoteStudentsDialog';
import { useAsync } from '@/hooks/useAsync';
import { academicsApi, studentsApi } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import {
  BOARDING_LABELS,
  STAFF_ROLES,
  STUDENT_STATUSES,
  STUDENT_STATUS_LABELS,
  type Student,
  type StudentStatus,
} from '@/types';

const STATUS_BADGE: Record<StudentStatus, string> = {
  ACTIVE: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  GRADUATED: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200',
  TRANSFERRED: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
  SUSPENDED: 'bg-red-50 text-red-700 ring-1 ring-red-200',
};

function fullName(s: Student) {
  return [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ');
}

function primaryGuardian(s: Student) {
  const g = s.guardians.find((x) => x.isPrimary) ?? s.guardians[0];
  return g?.parentUserId ?? null;
}

export default function StudentsPage() {
  const router = useRouter();
  const token = useAuthStore((s) => s.token);
  const role = useAuthStore((s) => s.user?.role);
  const canAccess = Boolean(token && role && STAFF_ROLES.includes(role));

  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [gradeId, setGradeId] = useState('ALL');
  const [streamId, setStreamId] = useState('ALL');
  const [status, setStatus] = useState('ALL');
  const [page, setPage] = useState(1);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [admitOpen, setAdmitOpen] = useState(false);
  const [promoteOpen, setPromoteOpen] = useState(false);
  const [notice, setNotice] = useState<{ text: string; tempPassword?: string } | null>(null);

  useEffect(() => {
    if (role && !STAFF_ROLES.includes(role)) {
      router.replace('/dashboard');
    }
  }, [role, router]);

  const metaFetcher = useCallback(async () => {
    const [grades, streams] = await Promise.all([
      academicsApi.listGrades(),
      academicsApi.listStreams(),
    ]);
    return { grades, streams };
  }, []);
  const { data: meta } = useAsync(metaFetcher, canAccess);

  const studentsFetcher = useCallback(
    () =>
      studentsApi.list({
        page,
        limit: 20,
        gradeId: gradeId === 'ALL' ? undefined : gradeId,
        streamId: streamId === 'ALL' ? undefined : streamId,
        status: status === 'ALL' ? undefined : (status as StudentStatus),
        search: appliedSearch || undefined,
      }),
    [page, gradeId, streamId, status, appliedSearch],
  );
  const { data, loading, error, reload } = useAsync(studentsFetcher, canAccess);

  if (!role || !STAFF_ROLES.includes(role)) return null;

  const canWrite = role === 'SCHOOL_ADMIN' || role === 'DEPUTY_HEAD';
  const canPromote = role === 'SCHOOL_ADMIN';

  const grades = meta?.grades ?? [];
  const streams = meta?.streams ?? [];
  const visibleStreams = gradeId === 'ALL' ? streams : streams.filter((s) => s.gradeId === gradeId);

  const students = data?.students ?? [];
  const pagination = data?.pagination ?? { page: 1, limit: 20, total: 0, totalPages: 1 };
  const hasFilters = Boolean(appliedSearch || gradeId !== 'ALL' || streamId !== 'ALL' || status !== 'ALL');

  const activeOnPage = students.filter((s) => s.status === 'ACTIVE');
  const allActiveSelected =
    activeOnPage.length > 0 && activeOnPage.every((s) => selectedIds.includes(s._id));

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAppliedSearch(searchInput.trim());
    setPage(1);
    setSelectedIds([]);
  }

  function handleGradeChange(next: string) {
    setGradeId(next);
    setStreamId('ALL');
    setPage(1);
    setSelectedIds([]);
  }

  function handleStreamChange(next: string) {
    setStreamId(next);
    setPage(1);
    setSelectedIds([]);
  }

  function handleStatusChange(next: string) {
    setStatus(next);
    setPage(1);
    setSelectedIds([]);
  }

  function clearFilters() {
    setSearchInput('');
    setAppliedSearch('');
    setGradeId('ALL');
    setStreamId('ALL');
    setStatus('ALL');
    setPage(1);
    setSelectedIds([]);
  }

  function toggleRow(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function toggleAllActive() {
    if (allActiveSelected) {
      const pageIds = new Set(activeOnPage.map((s) => s._id));
      setSelectedIds((prev) => prev.filter((id) => !pageIds.has(id)));
    } else {
      setSelectedIds((prev) => [...new Set([...prev, ...activeOnPage.map((s) => s._id)])]);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Students</h2>
          <p className="mt-1 text-sm text-slate-500">
            NEMIS &amp; CBE learner registry — {pagination.total} learner
            {pagination.total === 1 ? '' : 's'}
            {hasFilters ? ' matching filters' : ' registered'}.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {canPromote && (
            <Button
              variant="outline"
              className="h-10 font-medium"
              onClick={() => setPromoteOpen(true)}
            >
              <ArrowUpRight className="size-4 text-primary" />
              Promote Students
              {selectedIds.length > 0 && (
                <Badge className="ml-1 bg-emerald-500 text-white">{selectedIds.length}</Badge>
              )}
            </Button>
          )}
          {canWrite && (
            <Button className="h-10 font-semibold" onClick={() => setAdmitOpen(true)}>
              <Plus className="size-4" /> Admit Student
            </Button>
          )}
        </div>
      </div>

      {notice && (
        <div className="flex items-start justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900">
          <div className="flex items-start gap-2">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-600" />
            <div className="space-y-1">
              <p>{notice.text}</p>
              {notice.tempPassword && (
                <p className="text-xs">
                  Parent temporary password:{' '}
                  <code className="rounded bg-white px-1.5 py-0.5 font-mono font-semibold text-emerald-900 ring-1 ring-emerald-200">
                    {notice.tempPassword}
                  </code>{' '}
                  — share this with the guardian so they can sign in.
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            aria-label="Dismiss notice"
            className="text-emerald-700 hover:text-emerald-900"
            onClick={() => setNotice(null)}
          >
            <X className="size-4" />
          </button>
        </div>
      )}

      {/* Filter bar */}
      <Card className="bg-white p-3">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
          <form onSubmit={handleSearchSubmit} className="flex flex-1 gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search by Name, Adm No, or UPI…"
                className="h-10 pl-9"
              />
            </div>
            <Button type="submit" variant="outline" className="h-10">
              Search
            </Button>
          </form>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 lg:flex lg:items-center">
            <div className="lg:w-40">
              <SimpleSelect
                value={gradeId}
                onValueChange={handleGradeChange}
                options={[
                  { value: 'ALL', label: 'All grades' },
                  ...grades.map((g) => ({ value: g._id, label: g.name })),
                ]}
              />
            </div>
            <div className="lg:w-40">
              <SimpleSelect
                value={streamId}
                onValueChange={handleStreamChange}
                options={[
                  { value: 'ALL', label: 'All streams' },
                  ...visibleStreams.map((s) => ({
                    value: s._id,
                    label: gradeId === 'ALL' ? `${grades.find((g) => g._id === s.gradeId)?.name ?? ''} ${s.name}`.trim() : s.name,
                  })),
                ]}
              />
            </div>
            <div className="lg:w-40">
              <SimpleSelect
                value={status}
                onValueChange={handleStatusChange}
                options={[
                  { value: 'ALL', label: 'All statuses' },
                  ...STUDENT_STATUSES.map((st) => ({ value: st, label: STUDENT_STATUS_LABELS[st] })),
                ]}
              />
            </div>
          </div>

          {hasFilters && (
            <Button variant="ghost" size="sm" className="h-10" onClick={clearFilters}>
              <X className="size-4" /> Clear
            </Button>
          )}
        </div>
      </Card>

      <ErrorAlert message={error} />

      <Card className="overflow-hidden bg-white p-0">
        {loading && !data ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="size-4 animate-spin" /> Loading students…
          </div>
        ) : students.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center">
            <Users className="size-8 text-slate-300" />
            <p className="font-medium text-slate-900">No students found</p>
            <p className="text-sm text-slate-500">
              {hasFilters
                ? 'Try adjusting or clearing your filters.'
                : 'Click “Admit Student” to register your first learner.'}
            </p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                {canPromote && (
                  <TableHead className="w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all active students on this page"
                      className="size-4 accent-emerald-500"
                      checked={allActiveSelected}
                      onChange={toggleAllActive}
                    />
                  </TableHead>
                )}
                <TableHead>Adm No</TableHead>
                <TableHead>Full Name</TableHead>
                <TableHead>UPI</TableHead>
                <TableHead>Grade &amp; Stream</TableHead>
                <TableHead>Boarding</TableHead>
                <TableHead>Primary Guardian</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Profile</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {students.map((s) => {
                const guardian = primaryGuardian(s);
                const checked = selectedIds.includes(s._id);
                return (
                  <TableRow key={s._id}>
                    {canPromote && (
                      <TableCell>
                        <input
                          type="checkbox"
                          aria-label={`Select ${fullName(s)}`}
                          className="size-4 accent-emerald-500 disabled:opacity-40"
                          checked={checked}
                          disabled={s.status !== 'ACTIVE'}
                          onChange={() => toggleRow(s._id)}
                        />
                      </TableCell>
                    )}
                    <TableCell className="font-mono text-xs font-medium text-slate-700">
                      {s.admissionNumber}
                    </TableCell>
                    <TableCell>
                      <Link
                        href={`/dashboard/students/${s._id}`}
                        className="font-medium text-slate-900 hover:text-emerald-700 hover:underline"
                      >
                        {fullName(s)}
                      </Link>
                      <div className="text-xs text-slate-500">{s.gender === 'MALE' ? 'Male' : 'Female'}</div>
                    </TableCell>
                    <TableCell className="font-mono text-xs text-slate-600">{s.upi || '—'}</TableCell>
                    <TableCell>
                      <span className="font-medium text-slate-900">
                        {s.currentGradeId?.name} {s.currentStreamId?.name}
                      </span>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary" className="gap-1">
                        {s.boardingStatus === 'BOARDING' && <GraduationCap className="size-3" />}
                        {BOARDING_LABELS[s.boardingStatus]}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {guardian ? (
                        <div>
                          <div className="text-sm text-slate-900">
                            {guardian.firstName} {guardian.lastName}
                          </div>
                          <div className="text-xs text-slate-500">{guardian.phone || guardian.email}</div>
                        </div>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge className={STATUS_BADGE[s.status]}>{STUDENT_STATUS_LABELS[s.status]}</Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`View ${fullName(s)}`}
                        nativeButton={false}
                        render={<Link href={`/dashboard/students/${s._id}`} />}
                      >
                        <Eye className="size-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}

        {/* Pagination footer */}
        {pagination.totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-sm text-slate-600">
            <span>
              Page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong> (
              {pagination.total} total)
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={pagination.page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="size-4" /> Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={pagination.page >= pagination.totalPages || loading}
                onClick={() => setPage((p) => p + 1)}
              >
                Next <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        )}
      </Card>

      <AdmitStudentDialog
        open={admitOpen}
        onOpenChange={setAdmitOpen}
        grades={grades}
        streams={streams}
        onAdmitted={(res, message) => {
          setNotice({ text: message, tempPassword: res.temporaryPassword });
          reload();
        }}
      />

      {canPromote && (
        <PromoteStudentsDialog
          open={promoteOpen}
          onOpenChange={setPromoteOpen}
          grades={grades}
          streams={streams}
          selectedIds={selectedIds}
          onPromoted={(_res, message) => {
            setNotice({ text: message });
            setSelectedIds([]);
            reload();
          }}
        />
      )}
    </div>
  );
}
