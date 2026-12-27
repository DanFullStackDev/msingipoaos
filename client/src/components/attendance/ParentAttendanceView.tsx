'use client';

import { useCallback, useState } from 'react';
import { CalendarCheck2, Loader2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ErrorAlert } from '@/components/academics/shared';
import { useAsync } from '@/hooks/useAsync';
import { attendanceApi } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { ATTENDANCE_STATUS_LABELS, type AttendanceStatus } from '@/types';

const STATUS_BADGE: Record<AttendanceStatus, string> = {
  PRESENT: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  ABSENT: 'bg-red-50 text-red-700 ring-1 ring-red-200',
  LATE: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  EXCUSED: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200',
};

export function ParentAttendanceView() {
  const [selectedChildId, setSelectedChildId] = useState<string>('ALL');

  const fetcher = useCallback(
    () =>
      attendanceApi.getParentSummary({
        studentId: selectedChildId === 'ALL' ? undefined : selectedChildId,
      }),
    [selectedChildId],
  );
  const { data, loading, error } = useAsync(fetcher);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500">
        <Loader2 className="size-4 animate-spin" /> Loading attendance history…
      </div>
    );
  }

  const children = data?.children ?? [];
  const summary = data?.summary ?? { total: 0, present: 0, absent: 0, late: 0, excused: 0, rate: 0 };
  const records = data?.records ?? [];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Attendance History</h2>
        <p className="mt-1 text-sm text-slate-500">
          Track daily and lesson attendance for your linked children (last 30 days by default).
        </p>
      </div>

      <ErrorAlert message={error} />

      {children.length > 1 && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setSelectedChildId('ALL')}
            className={`h-9 rounded-full border px-3.5 text-sm font-medium transition-colors ${
              selectedChildId === 'ALL'
                ? 'border-[#0F172A] bg-[#0F172A] text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            All Children ({children.length})
          </button>
          {children.map((c) => (
            <button
              key={c._id}
              type="button"
              onClick={() => setSelectedChildId(c._id)}
              className={`h-9 rounded-full border px-3.5 text-sm font-medium transition-colors ${
                selectedChildId === c._id
                  ? 'border-[#0F172A] bg-[#0F172A] text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {c.firstName} {c.lastName}
            </button>
          ))}
        </div>
      )}

      {/* Term KPI pills */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <Card className="bg-white">
          <CardContent className="pt-4">
            <p className="text-xs font-medium text-slate-500 uppercase">Attendance Rate</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">
              {summary.total > 0 ? `${summary.rate}%` : '—'}
            </p>
          </CardContent>
        </Card>
        <Card className="border-emerald-200 bg-emerald-50/50">
          <CardContent className="pt-4">
            <p className="text-xs font-medium text-emerald-700 uppercase">Present</p>
            <p className="mt-1 text-2xl font-bold text-emerald-800">{summary.present}</p>
          </CardContent>
        </Card>
        <Card className="border-red-200 bg-red-50/50">
          <CardContent className="pt-4">
            <p className="text-xs font-medium text-red-700 uppercase">Absent</p>
            <p className="mt-1 text-2xl font-bold text-red-800">{summary.absent}</p>
          </CardContent>
        </Card>
        <Card className="border-amber-200 bg-amber-50/50">
          <CardContent className="pt-4">
            <p className="text-xs font-medium text-amber-700 uppercase">Late</p>
            <p className="mt-1 text-2xl font-bold text-amber-800">{summary.late}</p>
          </CardContent>
        </Card>
        <Card className="bg-white">
          <CardContent className="pt-4">
            <p className="text-xs font-medium text-slate-500 uppercase">Excused</p>
            <p className="mt-1 text-2xl font-bold text-slate-800">{summary.excused}</p>
          </CardContent>
        </Card>
      </div>

      {/* Chronological Attendance Log */}
      <Card className="overflow-hidden bg-white p-0">
        {records.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-14 text-center">
            <CalendarCheck2 className="size-8 text-slate-300" />
            <p className="font-medium text-slate-900">No attendance records yet</p>
            <p className="text-sm text-slate-500">Attendance marked by teachers will appear here.</p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Learner</TableHead>
                <TableHead>Session</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Remark</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {records.map((r) => {
                const s = typeof r.studentId === 'object' && r.studentId ? r.studentId : null;
                const la = typeof r.learningAreaId === 'object' && r.learningAreaId ? r.learningAreaId : null;
                return (
                  <TableRow key={r._id}>
                    <TableCell className="text-sm text-slate-700">{formatDate(`${r.date}T00:00:00.000Z`)}</TableCell>
                    <TableCell className="font-medium text-slate-900">
                      {s ? `${s.firstName} ${s.lastName}` : '—'}
                    </TableCell>
                    <TableCell className="text-xs text-slate-600">
                      {r.session === 'LESSON' && la ? `${la.name} (Lesson)` : 'Daily Roll Call'}
                    </TableCell>
                    <TableCell>
                      <Badge className={STATUS_BADGE[r.status]}>
                        {ATTENDANCE_STATUS_LABELS[r.status]}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-sm text-slate-600">{r.remark || '—'}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
