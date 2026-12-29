'use client';

import { useCallback, useState } from 'react';
import {
  BookOpen,
  CalendarCheck2,
  CheckCheck,
  CheckCircle2,
  Loader2,
  Save,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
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
import { academicsApi, attendanceApi, getErrorMessage, staffApi } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import {
  ATTENDANCE_STATUSES,
  ATTENDANCE_STATUS_LABELS,
  type AttendanceSession,
  type AttendanceSheetResponse,
  type AttendanceStatus,
} from '@/types';

const PILL_ACTIVE: Record<AttendanceStatus, string> = {
  PRESENT: 'bg-emerald-600 text-white border-emerald-600',
  ABSENT: 'bg-red-600 text-white border-red-600',
  LATE: 'bg-amber-500 text-white border-amber-500',
  EXCUSED: 'bg-slate-600 text-white border-slate-600',
};

const PILL_IDLE: Record<AttendanceStatus, string> = {
  PRESENT: 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50',
  ABSENT: 'bg-white text-red-700 border-red-200 hover:bg-red-50',
  LATE: 'bg-white text-amber-700 border-amber-200 hover:bg-amber-50',
  EXCUSED: 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50',
};

function getTodayEAT(): string {
  return new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
}

interface DraftEntry {
  status: AttendanceStatus | '';
  remark: string;
  dirty: boolean;
}

function AttendanceRollTable({
  sheet,
  onSaved,
}: {
  sheet: AttendanceSheetResponse;
  onSaved: (message: string) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, DraftEntry>>(() => {
    const init: Record<string, DraftEntry> = {};
    for (const row of sheet.rows) {
      init[row.student._id] = {
        status: row.attendance?.status ?? '',
        remark: row.attendance?.remark ?? '',
        dirty: false,
      };
    }
    return init;
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  function setStudent(studentId: string, patch: Partial<Omit<DraftEntry, 'dirty'>>) {
    setDrafts((prev) => ({
      ...prev,
      [studentId]: { ...prev[studentId], ...patch, dirty: true },
    }));
  }

  function markAllPresent() {
    setDrafts((prev) => {
      const next = { ...prev };
      for (const row of sheet.rows) {
        next[row.student._id] = {
          ...(next[row.student._id] ?? { remark: '' }),
          status: 'PRESENT',
          dirty: true,
        };
      }
      return next;
    });
  }

  const counts = { PRESENT: 0, ABSENT: 0, LATE: 0, EXCUSED: 0, UNMARKED: 0 };
  for (const row of sheet.rows) {
    const st = drafts[row.student._id]?.status;
    if (st && st in counts) counts[st]++;
    else counts.UNMARKED++;
  }

  const dirtyRecords = sheet.rows
    .map((r) => ({ studentId: r.student._id, draft: drafts[r.student._id] }))
    .filter((x) => x.draft?.dirty && x.draft.status !== '');

  async function saveAttendance() {
    if (dirtyRecords.length === 0) return;
    setSaving(true);
    setSaveError(null);
    try {
      const res = await attendanceApi.bulkUpsert({
        academicYearId: sheet.meta.academicYear._id,
        termName: sheet.meta.termName,
        streamId: sheet.meta.stream._id,
        date: sheet.meta.date,
        session: sheet.meta.session,
        learningAreaId: sheet.meta.learningArea?._id ?? null,
        records: dirtyRecords.map(({ studentId, draft }) => ({
          studentId,
          status: draft.status as AttendanceStatus,
          remark: draft.remark.trim() || null,
        })),
      });
      setDrafts((prev) => {
        const next = { ...prev };
        for (const { studentId } of dirtyRecords) {
          if (next[studentId]) next[studentId] = { ...next[studentId], dirty: false };
        }
        return next;
      });
      onSaved(res.message);
    } catch (err) {
      setSaveError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
          <Badge className="bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
            Present: {counts.PRESENT}
          </Badge>
          <Badge className="bg-red-50 text-red-700 ring-1 ring-red-200">
            Absent: {counts.ABSENT}
          </Badge>
          <Badge className="bg-amber-50 text-amber-800 ring-1 ring-amber-200">
            Late: {counts.LATE}
          </Badge>
          <Badge className="bg-slate-100 text-slate-700 ring-1 ring-slate-200">
            Excused: {counts.EXCUSED}
          </Badge>
          {counts.UNMARKED > 0 && (
            <Badge variant="outline" className="text-slate-500">
              Unmarked: {counts.UNMARKED}
            </Badge>
          )}
        </div>

        <Button
          variant="outline"
          size="sm"
          className="h-9 gap-1.5 border-emerald-200 text-emerald-700 hover:bg-emerald-50"
          disabled={sheet.rows.length === 0}
          onClick={markAllPresent}
        >
          <CheckCheck className="size-4" /> Mark All Present
        </Button>
      </div>

      <ErrorAlert message={saveError} />

      <Card className="overflow-hidden bg-white p-0">
        {sheet.rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center">
            <CalendarCheck2 className="size-8 text-slate-300" />
            <p className="font-medium text-slate-900">No active learners in this stream</p>
            <p className="text-sm text-slate-500">
              Admit learners into {sheet.meta.grade.name} {sheet.meta.stream.name} first.
            </p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Adm No</TableHead>
                <TableHead>Learner</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="min-w-48">Remark (optional)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sheet.rows.map(({ student }) => {
                const draft = drafts[student._id] ?? { status: '', remark: '', dirty: false };
                const name = [student.firstName, student.middleName, student.lastName]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <TableRow key={student._id} className={draft.dirty ? 'bg-emerald-50/30' : ''}>
                    <TableCell className="font-mono text-xs font-medium text-slate-700">
                      {student.admissionNumber}
                    </TableCell>
                    <TableCell className="font-medium text-slate-900">{name}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1.5">
                        {ATTENDANCE_STATUSES.map((st) => {
                          const active = draft.status === st;
                          return (
                            <button
                              key={st}
                              type="button"
                              onClick={() => setStudent(student._id, { status: st })}
                              className={`h-8 rounded-md border px-2.5 text-xs font-semibold transition-colors ${
                                active ? PILL_ACTIVE[st] : PILL_IDLE[st]
                              }`}
                            >
                              {ATTENDANCE_STATUS_LABELS[st]}
                            </button>
                          );
                        })}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Input
                        value={draft.remark}
                        onChange={(e) => setStudent(student._id, { remark: e.target.value })}
                        placeholder="e.g. Sent home sick, parent notified…"
                        className="h-9"
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Card>

      <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
        <div className="text-sm">
          {dirtyRecords.length > 0 ? (
            <Badge className="bg-amber-50 text-amber-800 ring-1 ring-amber-200">
              {dirtyRecords.length} unsaved change{dirtyRecords.length === 1 ? '' : 's'}
            </Badge>
          ) : (
            <span className="text-slate-500">Attendance register is up to date.</span>
          )}
        </div>

        <Button
          onClick={() => void saveAttendance()}
          disabled={saving || dirtyRecords.length === 0}
          className="h-10 font-semibold"
        >
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          {saving ? 'Saving…' : 'Save Attendance'}
        </Button>
      </div>
    </div>
  );
}

export function StaffAttendanceView() {
  const user = useAuthStore((s) => s.user);
  const role = user?.role;
  const userId = user?.id ?? '';

  const isSubjectTeacher = role === 'SUBJECT_TEACHER';
  const [date, setDate] = useState(() => getTodayEAT());
  const [session, setSession] = useState<AttendanceSession>(() =>
    role === 'SUBJECT_TEACHER' ? 'LESSON' : 'DAILY',
  );
  const [gradeId, setGradeId] = useState('');
  const [streamId, setStreamId] = useState('');
  const [learningAreaId, setLearningAreaId] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const isAdminOrDeputy = role === 'SCHOOL_ADMIN' || role === 'DEPUTY_HEAD';
  const isTeacher = role === 'CLASS_TEACHER' || role === 'SUBJECT_TEACHER';

  const metaFetcher = useCallback(async () => {
    const [grades, streams, learningAreas, assignRes] = await Promise.all([
      academicsApi.listGrades(),
      academicsApi.listStreams(),
      academicsApi.listLearningAreas({ includeStrands: false }),
      isTeacher && userId
        ? staffApi.listAssignments({ teacherId: userId })
        : Promise.resolve({ academicYear: null, assignments: [] }),
    ]);
    return { grades, streams, learningAreas, assignments: assignRes.assignments };
  }, [isTeacher, userId]);

  const { data: meta, loading: metaLoading, error: metaError } = useAsync(metaFetcher, Boolean(user));

  const grades = meta?.grades ?? [];
  const streams = meta?.streams ?? [];
  const learningAreas = meta?.learningAreas ?? [];
  const assignments = meta?.assignments ?? [];

  const assignedStreamIds = new Set(assignments.map((a) => a.streamId?._id).filter(Boolean));
  const myClassTeacherStreamIds = new Set(
    streams.filter((s) => s.classTeacher?._id === userId).map((s) => s._id),
  );
  const canMarkDaily = isAdminOrDeputy || myClassTeacherStreamIds.size > 0;
  const effectiveSession: AttendanceSession =
    isSubjectTeacher && !canMarkDaily ? 'LESSON' : session;

  const allowedStreams = isAdminOrDeputy
    ? streams
    : effectiveSession === 'DAILY'
      ? streams.filter((s) => myClassTeacherStreamIds.has(s._id))
      : streams.filter(
          (s) => assignedStreamIds.has(s._id) || myClassTeacherStreamIds.has(s._id),
        );
  const allowedGradeIds = new Set(allowedStreams.map((s) => s.gradeId));
  const allowedGrades = isAdminOrDeputy ? grades : grades.filter((g) => allowedGradeIds.has(g._id));
  const visibleStreams = gradeId ? allowedStreams.filter((s) => s.gradeId === gradeId) : [];

  const selectedGrade = grades.find((g) => g._id === gradeId) ?? null;
  const isClassTeacherForStream = myClassTeacherStreamIds.has(streamId);
  const assignedLaIdsForStream = new Set(
    assignments.filter((a) => a.streamId?._id === streamId).map((a) => a.learningAreaId?._id),
  );
  const visibleLas = selectedGrade
    ? learningAreas.filter((la) => {
        if (la.level !== selectedGrade.level) return false;
        if (isAdminOrDeputy || (role === 'CLASS_TEACHER' && isClassTeacherForStream)) return true;
        return assignedLaIdsForStream.has(la._id);
      })
    : [];

  const canLoadSheet = Boolean(
    date && streamId && (effectiveSession === 'DAILY' || (effectiveSession === 'LESSON' && learningAreaId)),
  );
  const sheetFetcher = useCallback(
    () =>
      attendanceApi.getSheet({
        streamId,
        date,
        session: effectiveSession,
        learningAreaId: effectiveSession === 'LESSON' ? learningAreaId : undefined,
      }),
    [streamId, date, effectiveSession, learningAreaId],
  );
  const { data: sheet, loading: sheetLoading, error: sheetError, reload } = useAsync(
    sheetFetcher,
    canLoadSheet,
  );

  const sheetKey = sheet
    ? `${sheet.meta.stream._id}-${sheet.meta.date}-${sheet.meta.session}-${sheet.meta.learningArea?._id ?? 'daily'}-${sheet.rows.map((r) => `${r.student._id}:${r.attendance?.status ?? ''}`).join(',')}`
    : '';

  if (metaLoading && !meta) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500">
        <Loader2 className="size-4 animate-spin" /> Loading attendance…
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Attendance</h2>
        <p className="mt-1 text-sm text-slate-500">
          Daily morning roll call for all levels and subject-lesson attendance for Junior School.
        </p>
      </div>

      <ErrorAlert message={metaError ?? sheetError} />

      <Card className="bg-white p-4">
        <div className="mb-4 flex flex-wrap gap-2">
          {canMarkDaily && (
            <button
              type="button"
              onClick={() => {
                setSession('DAILY');
                setLearningAreaId('');
              }}
              className={`inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-medium transition-colors ${
                effectiveSession === 'DAILY'
                  ? 'border-[#0F172A] bg-[#0F172A] text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <CalendarCheck2 className="size-4" /> Daily Roll Call
            </button>
          )}
          <button
            type="button"
            onClick={() => setSession('LESSON')}
            className={`inline-flex h-10 items-center gap-2 rounded-lg border px-4 text-sm font-medium transition-colors ${
              effectiveSession === 'LESSON'
                ? 'border-[#0F172A] bg-[#0F172A] text-white'
                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            <BookOpen className="size-4" /> JS Lesson Attendance
          </button>
        </div>

        <div className={`grid gap-3 sm:grid-cols-2 ${effectiveSession === 'LESSON' ? 'lg:grid-cols-4' : 'lg:grid-cols-3'}`}>
          <div className="space-y-1.5">
            <Label htmlFor="att-date">Date</Label>
            <Input
              id="att-date"
              type="date"
              max={getTodayEAT()}
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-10"
            />
          </div>
          <div className="space-y-1.5">
            <Label>Grade</Label>
            <SimpleSelect
              value={gradeId}
              onValueChange={(v) => {
                setGradeId(v);
                setStreamId('');
                setLearningAreaId('');
              }}
              placeholder="Select grade"
              options={allowedGrades.map((g) => ({ value: g._id, label: g.name }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Stream</Label>
            <SimpleSelect
              value={streamId}
              onValueChange={(v) => {
                setStreamId(v);
                setLearningAreaId('');
              }}
              disabled={!gradeId}
              placeholder={gradeId ? 'Select stream' : 'Choose grade first'}
              options={visibleStreams.map((s) => ({ value: s._id, label: s.name }))}
            />
          </div>
          {effectiveSession === 'LESSON' && (
            <div className="space-y-1.5">
              <Label>Learning Area</Label>
              <SimpleSelect
                value={learningAreaId}
                onValueChange={setLearningAreaId}
                disabled={!streamId}
                placeholder={streamId ? 'Select learning area' : 'Choose stream first'}
                options={visibleLas.map((la) => ({
                  value: la._id,
                  label: `${la.name} (${la.code})`,
                }))}
              />
            </div>
          )}
        </div>
      </Card>

      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
            <span>{notice}</span>
          </div>
          <button type="button" aria-label="Dismiss" onClick={() => setNotice(null)}>
            <X className="size-4 text-emerald-700" />
          </button>
        </div>
      )}

      {!isAdminOrDeputy && allowedStreams.length === 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          You are not assigned to any stream yet. Ask your School Admin or Deputy Head to assign your classes.
        </div>
      )}

      {!canLoadSheet ? (
        <Card className="items-center gap-2 bg-white py-16 text-center">
          <CalendarCheck2 className="size-8 text-slate-300" />
          <p className="font-medium text-slate-900">Select a class to load the roll call</p>
          <p className="text-sm text-slate-500">
            Choose a date, grade, and stream{session === 'LESSON' ? ', plus a learning area,' : ''} above.
          </p>
        </Card>
      ) : sheetLoading && !sheet ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
          <Loader2 className="size-4 animate-spin" /> Loading roll call…
        </div>
      ) : sheet ? (
        <AttendanceRollTable
          key={sheetKey}
          sheet={sheet}
          onSaved={(msg) => {
            setNotice(msg);
            reload();
          }}
        />
      ) : null}
    </div>
  );
}
