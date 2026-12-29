'use client';

import { useCallback } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowRight,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Megaphone,
  Pin,
  ReceiptText,
  UserCog,
  Users,
  Wallet,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ErrorAlert } from '@/components/academics/shared';
import { TermTransitionBanner } from '@/components/academics/TermTransitionBanner';
import { useAsync } from '@/hooks/useAsync';
import { dashboardApi } from '@/lib/api';
import { formatDate, formatDateTime, formatKes } from '@/lib/format';
import { useAuthStore } from '@/store/authStore';
import {
  ANNOUNCEMENT_AUDIENCE_LABELS,
  CURRICULUM_LEVEL_HINTS,
  CURRICULUM_LEVEL_LABELS,
  LEVEL_LABELS,
  PAYMENT_METHOD_LABELS,
  ROLE_LABELS,
  type Announcement,
  type CurriculumLevel,
  type DashboardOverview,
} from '@/types';

const LEVEL_BAR_COLORS: Record<CurriculumLevel, string> = {
  PRE_PRIMARY: 'bg-sky-500',
  LOWER_PRIMARY: 'bg-emerald-500',
  UPPER_PRIMARY: 'bg-indigo-500',
  JUNIOR_SCHOOL: 'bg-amber-500',
};

function AnnouncementsFeed({ announcements }: { announcements: Announcement[] }) {
  return (
    <Card className="bg-white">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Megaphone className="size-4 text-primary" /> Latest Announcements
        </CardTitle>
        <Link
          href="/dashboard/announcements"
          className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
        >
          View all <ArrowRight className="size-3" />
        </Link>
      </CardHeader>
      <CardContent>
        {announcements.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">No announcements posted yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {announcements.map((a) => (
              <li key={a._id} className="space-y-1 py-3 first:pt-0 last:pb-0">
                <div className="flex flex-wrap items-center gap-1.5">
                  {a.isPinned && (
                    <Badge className="bg-emerald-500 px-1.5 py-0 text-[10px] text-white">
                      <Pin className="size-2.5" /> Pinned
                    </Badge>
                  )}
                  <span className="font-medium text-slate-900">{a.title}</span>
                  <Badge variant="secondary" className="ml-auto text-[10px]">
                    {ANNOUNCEMENT_AUDIENCE_LABELS[a.audience]}
                  </Badge>
                </div>
                <p className="line-clamp-2 text-xs text-slate-600">{a.body}</p>
                <p className="text-[11px] text-slate-400">{formatDateTime(a.createdAt)}</p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function SuperAdminOverview({ data }: { data: Extract<DashboardOverview, { role: 'SUPER_ADMIN' }> }) {
  const { stats, recentSchools } = data;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="bg-white">
          <CardContent className="pt-5">
            <p className="text-xs font-medium text-slate-500 uppercase">Total Schools</p>
            <p className="mt-1 text-3xl font-bold text-slate-900">{stats.totalSchools}</p>
          </CardContent>
        </Card>
        <Card className="bg-white">
          <CardContent className="pt-5">
            <p className="text-xs font-medium text-slate-500 uppercase">Active</p>
            <p className="mt-1 text-3xl font-bold text-emerald-700">{stats.activeSchools}</p>
          </CardContent>
        </Card>
        <Card className="bg-white">
          <CardContent className="pt-5">
            <p className="text-xs font-medium text-slate-500 uppercase">On Trial</p>
            <p className="mt-1 text-3xl font-bold text-amber-600">{stats.trialSchools}</p>
          </CardContent>
        </Card>
        <Card className="bg-white">
          <CardContent className="pt-5">
            <p className="text-xs font-medium text-slate-500 uppercase">Suspended</p>
            <p className="mt-1 text-3xl font-bold text-red-600">{stats.suspendedSchools}</p>
          </CardContent>
        </Card>
      </div>

      <Card className="overflow-hidden bg-white p-0">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <h3 className="flex items-center gap-2 font-semibold text-slate-900">
            <Building2 className="size-4 text-primary" /> Recently Onboarded Schools
          </h3>
          <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/dashboard/schools" />}>
            Manage Schools <ArrowRight className="size-3.5" />
          </Button>
        </div>
        {recentSchools.length === 0 ? (
          <p className="py-10 text-center text-sm text-slate-500">No schools onboarded yet.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>School</TableHead>
                <TableHead>Code</TableHead>
                <TableHead>Levels</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden sm:table-cell">Onboarded</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recentSchools.map((s) => (
                <TableRow key={s._id}>
                  <TableCell className="font-medium text-slate-900">{s.name}</TableCell>
                  <TableCell className="font-mono text-xs">{s.code}</TableCell>
                  <TableCell>
                    <div className="flex flex-wrap gap-1">
                      {s.levelsOffered.map((l) => (
                        <Badge key={l} variant="secondary" className="text-[11px]">
                          {LEVEL_LABELS[l]}
                        </Badge>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge
                      className={
                        s.subscriptionStatus === 'ACTIVE'
                          ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                          : s.subscriptionStatus === 'TRIAL'
                            ? 'bg-amber-50 text-amber-800 ring-1 ring-amber-200'
                            : 'bg-red-50 text-red-700 ring-1 ring-red-200'
                      }
                    >
                      {s.subscriptionStatus}
                    </Badge>
                  </TableCell>
                  <TableCell className="hidden text-xs text-slate-500 sm:table-cell">
                    {formatDate(s.createdAt)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  );
}

function AdminOverview({
  data,
}: {
  data: Extract<DashboardOverview, { role: 'SCHOOL_ADMIN' | 'DEPUTY_HEAD' }>;
}) {
  const { stats, studentsByLevel, finance, announcements, termContext } = data;
  const totalForBar = Math.max(1, stats.activeStudents);

  return (
    <div className="space-y-6">
      <TermTransitionBanner />

      {/* KPI Row */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="bg-white">
          <CardContent className="flex items-start justify-between pt-5">
            <div>
              <p className="text-xs font-medium text-slate-500 uppercase">Active Learners</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{stats.activeStudents}</p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Users className="size-5" />
            </span>
          </CardContent>
        </Card>
        <Card className="bg-white">
          <CardContent className="flex items-start justify-between pt-5">
            <div>
              <p className="text-xs font-medium text-slate-500 uppercase">Active Staff</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{stats.activeStaff}</p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
              <UserCog className="size-5" />
            </span>
          </CardContent>
        </Card>
        <Card className="bg-white">
          <CardContent className="flex items-start justify-between pt-5">
            <div>
              <p className="text-xs font-medium text-slate-500 uppercase">Today’s Attendance</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {stats.todayAttendanceRate !== null ? `${stats.todayAttendanceRate}%` : '—'}
              </p>
              <p className="text-xs text-slate-500">
                {stats.todayMarkedCount > 0
                  ? `${stats.todayPresentCount} of ${stats.todayMarkedCount} marked present`
                  : 'No roll call marked yet'}
              </p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <CalendarCheck2 className="size-5" />
            </span>
          </CardContent>
        </Card>
        <Card className="bg-white">
          <CardContent className="flex items-start justify-between pt-5">
            <div>
              <p className="text-xs font-medium text-slate-500 uppercase">
                Fees Collected {termContext?.termName ? `(${termContext.termName})` : ''}
              </p>
              <p className="mt-1 text-xl font-bold text-emerald-700">
                {formatKes(finance.totalCollected)}
              </p>
              {finance.hasActiveTerm ? (
                <>
                  <p className="text-xs text-red-600">Arrears: {formatKes(finance.totalBalance)}</p>
                  {(finance.optionalBilled ?? 0) > 0 && (
                    <p className="text-[11px] text-amber-700">
                      + {formatKes(finance.optionalBalance ?? 0)} optional
                    </p>
                  )}
                </>
              ) : (
                <p className="text-xs text-amber-700">No active term set</p>
              )}
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Wallet className="size-5" />
            </span>
          </CardContent>
        </Card>
      </div>

      {/* Quick Actions */}
      <div className="flex flex-wrap gap-2">
        <Button className="h-10 font-semibold" nativeButton={false} render={<Link href="/dashboard/attendance" />}>
          <CalendarCheck2 className="size-4" /> Mark Attendance
        </Button>
        <Button variant="outline" className="h-10 bg-white" nativeButton={false} render={<Link href="/dashboard/assessments" />}>
          <ClipboardCheck className="size-4 text-primary" /> Enter CBE Rubrics
        </Button>
        <Button variant="outline" className="h-10 bg-white" nativeButton={false} render={<Link href="/dashboard/students" />}>
          <Users className="size-4 text-primary" /> Admit Student
        </Button>
        {data.role === 'SCHOOL_ADMIN' && (
          <Button variant="outline" className="h-10 bg-white" nativeButton={false} render={<Link href="/dashboard/finance" />}>
            <Wallet className="size-4 text-primary" /> Record Payment
          </Button>
        )}
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Learners by CBE Level */}
        <Card className="bg-white">
          <CardHeader>
            <CardTitle className="text-base">Learners by CBE Level</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {stats.activeStudents > 0 && (
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-slate-100">
                {studentsByLevel.map((row) =>
                  row.count > 0 ? (
                    <div
                      key={row.level}
                      className={LEVEL_BAR_COLORS[row.level]}
                      style={{ width: `${(row.count / totalForBar) * 100}%` }}
                      title={`${CURRICULUM_LEVEL_LABELS[row.level]}: ${row.count}`}
                    />
                  ) : null,
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              {studentsByLevel.map((row) => (
                <div key={row.level} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex items-center gap-2">
                    <span className={`size-2.5 rounded-full ${LEVEL_BAR_COLORS[row.level]}`} />
                    <span className="text-xs font-semibold text-slate-800">
                      {CURRICULUM_LEVEL_LABELS[row.level]}
                    </span>
                  </div>
                  <p className="mt-1.5 text-2xl font-bold text-slate-900">{row.count}</p>
                  <p className="text-[11px] text-slate-500">{CURRICULUM_LEVEL_HINTS[row.level]}</p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        <AnnouncementsFeed announcements={announcements} />
      </div>
    </div>
  );
}

function BursarOverview({ data }: { data: Extract<DashboardOverview, { role: 'BURSAR' }> }) {
  const { finance, recentPayments, announcements } = data;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="bg-white">
          <CardContent className="pt-5">
            <p className="text-xs font-medium text-slate-500 uppercase">Total Billed</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{formatKes(finance.totalBilled)}</p>
            {!finance.hasActiveTerm && <p className="text-xs text-amber-700">No active term set</p>}
          </CardContent>
        </Card>
        <Card className="bg-white">
          <CardContent className="pt-5">
            <p className="text-xs font-medium text-slate-500 uppercase">Total Collected</p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">
              {formatKes(finance.totalCollected)}
            </p>
            <p className="text-xs text-slate-500">
              {finance.hasActiveTerm ? `${finance.collectionRate}% collection rate` : 'No active term set'}
            </p>
          </CardContent>
        </Card>
        <Card className="bg-white">
          <CardContent className="pt-5">
            <p className="text-xs font-medium text-slate-500 uppercase">Outstanding Arrears</p>
            <p className="mt-1 text-2xl font-bold text-red-600">{formatKes(finance.totalBalance)}</p>
            {(finance.optionalBilled ?? 0) > 0 && (
              <p className="text-[11px] text-amber-700">
                Excludes {formatKes(finance.optionalBalance ?? 0)} optional
              </p>
            )}
          </CardContent>
        </Card>
        <Card className="bg-white">
          <CardContent className="pt-5">
            <p className="text-xs font-medium text-slate-500 uppercase">Unpaid / Partial Invoices</p>
            <p className="mt-1 text-2xl font-bold text-amber-600">
              {finance.unpaidCount + finance.partialCount}
            </p>
            <p className="text-xs text-slate-500">
              {finance.unpaidCount} unpaid · {finance.partialCount} partial
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button className="h-10 font-semibold" nativeButton={false} render={<Link href="/dashboard/finance" />}>
          <Wallet className="size-4" /> Open Finance Engine
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="bg-white">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ReceiptText className="size-4 text-primary" /> Latest Verified Payments
            </CardTitle>
          </CardHeader>
          <CardContent>
            {recentPayments.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">No verified payments yet.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {recentPayments.map((p) => (
                  <li key={p._id} className="flex items-center justify-between gap-3 py-2.5">
                    <div>
                      <p className="text-sm font-medium text-slate-900">
                        {p.studentId ? `${p.studentId.firstName} ${p.studentId.lastName}` : 'Learner'}
                      </p>
                      <p className="text-xs text-slate-500">
                        <span className="font-mono">{p.receiptNumber}</span> · {PAYMENT_METHOD_LABELS[p.method]}
                      </p>
                    </div>
                    <span className="font-semibold text-emerald-700">{formatKes(p.amount)}</span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <AnnouncementsFeed announcements={announcements} />
      </div>
    </div>
  );
}

function TeacherOverview({
  data,
}: {
  data: Extract<DashboardOverview, { role: 'CLASS_TEACHER' | 'SUBJECT_TEACHER' }>;
}) {
  const { stats, rollCallStreams, assignments, announcements } = data;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Card className="bg-white">
          <CardContent className="pt-5">
            <p className="text-xs font-medium text-slate-500 uppercase">Assigned Streams</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{stats.assignedStreamCount}</p>
          </CardContent>
        </Card>
        <Card className="bg-white">
          <CardContent className="pt-5">
            <p className="text-xs font-medium text-slate-500 uppercase">Assigned Learning Areas</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{stats.assignedSubjectsCount}</p>
          </CardContent>
        </Card>
        <Card className="bg-white">
          <CardContent className="pt-5">
            <p className="text-xs font-medium text-slate-500 uppercase">Today’s Roll Calls Done</p>
            <p className="mt-1 text-2xl font-bold text-emerald-700">
              {stats.rollCallsCompleted} / {stats.classStreamCount}
            </p>
          </CardContent>
        </Card>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button className="h-10 font-semibold" nativeButton={false} render={<Link href="/dashboard/attendance" />}>
          <CalendarCheck2 className="size-4" /> Mark Attendance
        </Button>
        <Button variant="outline" className="h-10 bg-white" nativeButton={false} render={<Link href="/dashboard/assessments" />}>
          <ClipboardCheck className="size-4 text-primary" /> Enter CBE Rubrics
        </Button>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="bg-white">
          <CardHeader>
            <CardTitle className="text-base">Today’s Roll Call &amp; Assignments</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {rollCallStreams.length > 0 && (
              <ul className="space-y-2">
                {rollCallStreams.map((rc) => (
                  <li
                    key={rc.streamId}
                    className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2.5"
                  >
                    <div>
                      <p className="font-medium text-slate-900">{rc.label}</p>
                      <p className="text-xs text-slate-500">
                        {rc.markedCount} / {rc.studentCount} learners marked
                      </p>
                    </div>
                    {rc.completed ? (
                      <Badge className="bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
                        <CheckCircle2 className="size-3" /> Complete
                      </Badge>
                    ) : (
                      <Badge className="bg-amber-50 text-amber-800 ring-1 ring-amber-200">
                        <AlertCircle className="size-3" /> Pending
                      </Badge>
                    )}
                  </li>
                ))}
              </ul>
            )}

            {assignments.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {assignments.map((a) => (
                  <Badge key={a._id} variant="secondary">
                    {a.gradeId?.name} {a.streamId?.name} · {a.learningAreaId?.name}
                  </Badge>
                ))}
              </div>
            )}

            {rollCallStreams.length === 0 && assignments.length === 0 && (
              <p className="py-4 text-center text-sm text-slate-500">
                No classes or subjects assigned yet.
              </p>
            )}
          </CardContent>
        </Card>

        <AnnouncementsFeed announcements={announcements} />
      </div>
    </div>
  );
}

function ParentOverview({ data }: { data: Extract<DashboardOverview, { role: 'PARENT' }> }) {
  const { children, announcements } = data;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2">
        {children.length === 0 ? (
          <Card className="bg-white p-6 md:col-span-2">
            <p className="text-center text-sm text-slate-500">
              No learners are linked to your parent account yet. Contact the school office.
            </p>
          </Card>
        ) : (
          children.map((child) => (
            <Card key={child._id} className="bg-white">
              <CardHeader className="pb-3">
                <CardTitle className="text-base">
                  {child.firstName} {child.lastName}
                </CardTitle>
                <p className="text-xs text-slate-500">
                  <span className="font-mono">{child.admissionNumber}</span> ·{' '}
                  {child.currentGradeId?.name} {child.currentStreamId?.name}
                </p>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">Term Fee Balance</p>
                    <p className={`font-bold ${child.feeBalance > 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                      {formatKes(child.feeBalance)}
                    </p>
                    {(child.optionalFeeBalance ?? 0) > 0 && (
                      <p className="text-[11px] text-amber-700">
                        + {formatKes(child.optionalFeeBalance ?? 0)} optional
                      </p>
                    )}
                    {child.hasActiveTerm === false && (
                      <p className="text-[11px] text-amber-700">No active term set</p>
                    )}
                  </div>
                  <div className="rounded-lg border border-slate-100 bg-slate-50 p-3">
                    <p className="text-xs text-slate-500">Attendance Rate</p>
                    <p className="font-bold text-slate-900">
                      {child.attendance.rate !== null ? `${child.attendance.rate}%` : '—'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button size="sm" className="h-9 font-semibold" nativeButton={false} render={<Link href="/dashboard/finance" />}>
                    <Wallet className="size-3.5" /> Fee Statement / Pay
                  </Button>
                  <Button variant="outline" size="sm" className="h-9" nativeButton={false} render={<Link href="/dashboard/assessments" />}>
                    <ClipboardCheck className="size-3.5 text-primary" /> CBE Reports
                  </Button>
                  <Button variant="outline" size="sm" className="h-9" nativeButton={false} render={<Link href="/dashboard/attendance" />}>
                    <CalendarCheck2 className="size-3.5 text-primary" /> Attendance
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      <AnnouncementsFeed announcements={announcements} />
    </div>
  );
}

export default function DashboardHome() {
  const { token, user, school } = useAuthStore();
  const fetcher = useCallback(() => dashboardApi.overview(), []);
  const { data, loading, error } = useAsync(fetcher, Boolean(token && user));

  if (!user) return null;
  const isSuper = user.role === 'SUPER_ADMIN';

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
            Welcome back, {user.firstName}
          </h2>
          <p className="text-sm text-slate-500">
            {isSuper
              ? 'Platform overview across all schools onboarded onto MsingiPoaOS.'
              : `${ROLE_LABELS[user.role]} dashboard · ${school?.name ?? 'Your school'}`}
          </p>
        </div>
        {data && 'termContext' in data && data.termContext && (
          <Badge className="w-fit bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
            {data.termContext.academicYearName}
            {data.termContext.termName ? ` · ${data.termContext.termName}` : ''}
          </Badge>
        )}
      </div>

      <ErrorAlert message={error} />

      {loading && !data ? (
        <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500">
          <Loader2 className="size-4 animate-spin text-primary" /> Loading live overview…
        </div>
      ) : !data ? null : data.role === 'SUPER_ADMIN' ? (
        <SuperAdminOverview data={data} />
      ) : data.role === 'SCHOOL_ADMIN' || data.role === 'DEPUTY_HEAD' ? (
        <AdminOverview data={data} />
      ) : data.role === 'BURSAR' ? (
        <BursarOverview data={data} />
      ) : data.role === 'CLASS_TEACHER' || data.role === 'SUBJECT_TEACHER' ? (
        <TeacherOverview data={data} />
      ) : data.role === 'PARENT' ? (
        <ParentOverview data={data} />
      ) : null}
    </div>
  );
}
