'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';
import { BookOpen, CalendarDays, Loader2, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ConfirmDialog, ErrorAlert, SimpleSelect } from '@/components/academics/shared';
import { useAsync } from '@/hooks/useAsync';
import { academicsApi, staffApi } from '@/lib/api';
import {
  CURRICULUM_LEVEL_LABELS,
  ROLE_LABELS,
  type TeacherAssignment,
} from '@/types';
import { AssignmentDialog } from './AssignmentDialog';

export function TeacherAssignmentsTab() {
  const [gradeFilter, setGradeFilter] = useState('ALL');
  const [teacherFilter, setTeacherFilter] = useState('ALL');

  const fetcher = useCallback(async () => {
    const [assignmentsData, grades, streams, learningAreas, allStaff] = await Promise.all([
      staffApi.listAssignments(),
      academicsApi.listGrades(),
      academicsApi.listStreams(),
      academicsApi.listLearningAreas({ includeStrands: false }),
      staffApi.list({ isActive: true }),
    ]);
    const teachers = allStaff.filter(
      (m) => m.role === 'SUBJECT_TEACHER' || m.role === 'CLASS_TEACHER',
    );
    return { ...assignmentsData, grades, streams, learningAreas, teachers };
  }, []);

  const { data, loading, error, reload } = useAsync(fetcher);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [toDelete, setToDelete] = useState<TeacherAssignment | null>(null);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
        <Loader2 className="size-4 animate-spin" /> Loading teacher assignments…
      </div>
    );
  }

  const academicYear = data?.academicYear ?? null;
  const assignments = data?.assignments ?? [];
  const grades = data?.grades ?? [];
  const streams = data?.streams ?? [];
  const learningAreas = data?.learningAreas ?? [];
  const teachers = data?.teachers ?? [];

  const filtered = assignments.filter((a) => {
    if (gradeFilter !== 'ALL' && a.gradeId?._id !== gradeFilter) return false;
    if (teacherFilter !== 'ALL' && a.teacherId?._id !== teacherFilter) return false;
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          {academicYear ? (
            <Badge className="bg-emerald-500 text-white">
              <CalendarDays className="size-3.5" /> Active Year: {academicYear.name}
            </Badge>
          ) : (
            <Badge className="bg-amber-50 text-amber-800 ring-1 ring-amber-200">
              <CalendarDays className="size-3.5" /> No active academic year
            </Badge>
          )}
          <span className="text-sm text-slate-500">
            Map Subject and Class Teachers to streams and learning areas.
          </span>
        </div>

        <Button
          className="h-10 self-start font-semibold sm:self-auto"
          disabled={!academicYear}
          onClick={() => setDialogOpen(true)}
        >
          <Plus className="size-4" /> Assign Teacher
        </Button>
      </div>

      {!academicYear && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          Activate an academic year in{' '}
          <Link href="/dashboard/academics" className="font-semibold underline">
            Academics → Years &amp; Terms
          </Link>{' '}
          before creating teacher assignments.
        </div>
      )}

      <ErrorAlert message={error} />

      {academicYear && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="w-full sm:w-52">
            <SimpleSelect
              value={gradeFilter}
              onValueChange={setGradeFilter}
              options={[
                { value: 'ALL', label: 'All grades' },
                ...grades.map((g) => ({ value: g._id, label: g.name })),
              ]}
            />
          </div>
          <div className="w-full sm:w-64">
            <SimpleSelect
              value={teacherFilter}
              onValueChange={setTeacherFilter}
              options={[
                { value: 'ALL', label: 'All teachers' },
                ...teachers.map((t) => ({ value: t._id, label: `${t.firstName} ${t.lastName}` })),
              ]}
            />
          </div>
        </div>
      )}

      <Card className="overflow-hidden bg-white p-0">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center">
            <BookOpen className="size-8 text-slate-300" />
            <p className="font-medium text-slate-900">No teacher assignments yet</p>
            <p className="max-w-md text-sm text-slate-500">
              {academicYear
                ? 'Assign Subject Teachers to Junior School streams and learning areas (e.g. Grade 7 North — Integrated Science).'
                : 'Once an academic year is active, you can map teachers to streams and subjects here.'}
            </p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Grade &amp; Stream</TableHead>
                <TableHead>Learning Area</TableHead>
                <TableHead>Assigned Teacher</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((a) => (
                <TableRow key={a._id}>
                  <TableCell>
                    <div className="font-medium text-slate-900">
                      {a.gradeId?.name} {a.streamId?.name}
                    </div>
                    <div className="text-xs text-slate-500">
                      {a.gradeId ? CURRICULUM_LEVEL_LABELS[a.gradeId.level] : ''}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-medium text-slate-900">{a.learningAreaId?.name}</span>
                      <Badge variant="outline" className="font-mono text-xs">
                        {a.learningAreaId?.code}
                      </Badge>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="font-medium text-slate-900">
                      {a.teacherId?.firstName} {a.teacherId?.lastName}
                    </div>
                    <div className="text-xs text-slate-500">
                      {a.teacherId ? ROLE_LABELS[a.teacherId.role] : ''}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Remove assignment"
                      className="text-red-600 hover:text-red-700"
                      onClick={() => setToDelete(a)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Card>

      {academicYear && (
        <AssignmentDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          academicYear={academicYear}
          grades={grades}
          streams={streams}
          learningAreas={learningAreas}
          teachers={teachers}
          onSaved={reload}
        />
      )}

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(open) => !open && setToDelete(null)}
        title="Remove teacher assignment?"
        description={
          toDelete
            ? `Unassign ${toDelete.teacherId?.firstName} ${toDelete.teacherId?.lastName} from ${toDelete.gradeId?.name} ${toDelete.streamId?.name} — ${toDelete.learningAreaId?.name}?`
            : ''
        }
        confirmLabel="Remove"
        onConfirm={async () => {
          await staffApi.deleteAssignment(toDelete!._id);
          reload();
        }}
      />
    </div>
  );
}
