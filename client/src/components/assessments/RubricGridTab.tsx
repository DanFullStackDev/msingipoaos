'use client';

import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Loader2, Lock, Save, X } from 'lucide-react';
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
import { ConfirmDialog, ErrorAlert, SimpleSelect } from '@/components/academics/shared';
import { useAsync } from '@/hooks/useAsync';
import { assessmentsApi, getErrorMessage, staffApi } from '@/lib/api';
import {
  ASSESSMENT_TYPES,
  ASSESSMENT_TYPE_LABELS,
  CBE_RUBRICS,
  RUBRIC_LABELS,
  TERM_NAMES,
  type AcademicYear,
  type AssessmentGridResponse,
  type AssessmentType,
  type CbeRubric,
  type Grade,
  type LearningArea,
  type Role,
  type Stream,
  type TeacherAssignment,
  type TermName,
} from '@/types';
import { RUBRIC_PILL_ACTIVE, RUBRIC_PILL_IDLE } from './rubricStyles';

const GENERAL_STRAND = '__GENERAL__';

interface DraftRow {
  rubric: CbeRubric | '';
  scorePercentage: string;
  teacherRemark: string;
  dirty: boolean;
}

function GridTable({
  grid,
  onSaved,
  onDirtyChange,
}: {
  grid: AssessmentGridResponse;
  onSaved: (message: string) => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, DraftRow>>(() => {
    const init: Record<string, DraftRow> = {};
    for (const row of grid.rows) {
      init[row.student._id] = {
        rubric: row.assessment?.rubric ?? '',
        scorePercentage:
          row.assessment?.scorePercentage !== undefined && row.assessment?.scorePercentage !== null
            ? String(row.assessment.scorePercentage)
            : '',
        teacherRemark: row.assessment?.teacherRemark ?? '',
        dirty: false,
      };
    }
    return init;
  });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const lockedIds = new Set(grid.rows.filter((r) => r.isPublished).map((r) => r.student._id));
  const lockedCount = lockedIds.size;

  const dirtyRows = grid.rows
    .filter((r) => !lockedIds.has(r.student._id))
    .map((r) => ({ studentId: r.student._id, draft: drafts[r.student._id] }))
    .filter((x) => x.draft?.dirty && x.draft.rubric !== '');

  const missingRubricDirty = grid.rows.filter(
    (r) => !lockedIds.has(r.student._id) && drafts[r.student._id]?.dirty && !drafts[r.student._id]?.rubric,
  ).length;

  const anyDirty = grid.rows.some(
    (r) => !lockedIds.has(r.student._id) && drafts[r.student._id]?.dirty,
  );

  useEffect(() => {
    if (!anyDirty) return;
    function handleBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = '';
    }
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [anyDirty]);

  const updateRow = (studentId: string, patch: Partial<Omit<DraftRow, 'dirty'>>) => {
    if (lockedIds.has(studentId)) return;
    setDrafts((prev) => ({
      ...prev,
      [studentId]: { ...prev[studentId], ...patch, dirty: true },
    }));
    onDirtyChange(true);
  };

  async function saveAll() {
    setSaveError(null);
    if (dirtyRows.length === 0) return;

    const entries: {
      studentId: string;
      rubric: CbeRubric;
      scorePercentage?: number | null;
      teacherRemark?: string | null;
    }[] = [];

    for (const { studentId, draft } of dirtyRows) {
      const rawScore = draft.scorePercentage.trim();
      let scorePercentage: number | null | undefined;
      if (rawScore === '') scorePercentage = null;
      else {
        const n = Number(rawScore);
        if (!Number.isFinite(n) || n < 0 || n > 100) {
          setSaveError('Score % must be between 0 and 100.');
          return;
        }
        scorePercentage = n;
      }

      entries.push({
        studentId,
        rubric: draft.rubric as CbeRubric,
        scorePercentage,
        teacherRemark: draft.teacherRemark.trim() || null,
      });
    }

    setSaving(true);
    try {
      const res = await assessmentsApi.bulkUpsert({
        academicYearId: grid.meta.academicYear._id,
        termName: grid.meta.termName,
        streamId: grid.meta.stream._id,
        learningAreaId: grid.meta.learningArea._id,
        assessmentType: grid.meta.assessmentType,
        strandName: grid.meta.strandName,
        entries,
      });
      setDrafts((prev) => {
        const next = { ...prev };
        for (const e of entries) {
          if (next[e.studentId]) next[e.studentId] = { ...next[e.studentId], dirty: false };
        }
        const stillDirty = Object.entries(next).some(
          ([sid, row]) => !lockedIds.has(sid) && row.dirty,
        );
        onDirtyChange(stillDirty);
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
      {lockedCount > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <Lock className="mt-0.5 size-4 shrink-0 text-amber-600" />
          <span>
            <strong>{lockedCount} learner{lockedCount === 1 ? '' : 's'} locked:</strong> Report cards for locked rows have already been published. Unpublish the stream or report card in <em>Report Cards &amp; KNEC Export</em> before making edits.
          </span>
        </div>
      )}

      <ErrorAlert message={saveError} />

      <Card className="overflow-hidden bg-white p-0">
        {grid.rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center">
            <ClipboardCheck className="size-8 text-slate-300" />
            <p className="font-medium text-slate-900">No active or assessed learners in this stream</p>
            <p className="text-sm text-slate-500">
              Admit learners into {grid.meta.grade.name} {grid.meta.stream.name} first.
            </p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Adm No</TableHead>
                <TableHead>Learner</TableHead>
                <TableHead>CBE Rubric (EE / ME / AE / BE)</TableHead>
                <TableHead className="w-28">Score (%)</TableHead>
                <TableHead className="min-w-52">Teacher Remark</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {grid.rows.map(({ student, isPublished }) => {
                const locked = Boolean(isPublished);
                const draft = drafts[student._id] ?? {
                  rubric: '',
                  scorePercentage: '',
                  teacherRemark: '',
                  dirty: false,
                };
                const name = [student.firstName, student.middleName, student.lastName]
                  .filter(Boolean)
                  .join(' ');
                return (
                  <TableRow
                    key={student._id}
                    className={
                      locked
                        ? 'bg-slate-50/80 opacity-85'
                        : draft.dirty
                          ? 'bg-emerald-50/30'
                          : ''
                    }
                  >
                    <TableCell className="font-mono text-xs font-medium text-slate-700">
                      {student.admissionNumber}
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium text-slate-900">{name}</span>
                        {locked && (
                          <Badge className="gap-1 bg-amber-50 px-1.5 py-0 text-[10px] text-amber-800 ring-1 ring-amber-200">
                            <Lock className="size-2.5" /> Published · Locked
                          </Badge>
                        )}
                      </div>
                      {student.upi && (
                        <div className="font-mono text-[11px] text-slate-500">UPI: {student.upi}</div>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        {CBE_RUBRICS.map((code) => {
                          const active = draft.rubric === code;
                          return (
                            <button
                              key={code}
                              type="button"
                              disabled={locked}
                              title={locked ? 'Published report card — locked' : RUBRIC_LABELS[code]}
                              onClick={() => updateRow(student._id, { rubric: code })}
                              className={`h-9 w-11 rounded-md border text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                                active ? RUBRIC_PILL_ACTIVE[code] : RUBRIC_PILL_IDLE[code]
                              }`}
                            >
                              {code}
                            </button>
                          );
                        })}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Input
                        type="number"
                        inputMode="decimal"
                        min={0}
                        max={100}
                        disabled={locked}
                        value={draft.scorePercentage}
                        onChange={(e) => updateRow(student._id, { scorePercentage: e.target.value })}
                        placeholder="0–100"
                        className="h-9"
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        disabled={locked}
                        value={draft.teacherRemark}
                        onChange={(e) => updateRow(student._id, { teacherRemark: e.target.value })}
                        placeholder={locked ? 'Locked (published)' : 'Short observation…'}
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

      {/* Sticky Save Bar */}
      <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {dirtyRows.length > 0 ? (
            <Badge className="bg-amber-50 text-amber-800 ring-1 ring-amber-200">
              {dirtyRows.length} unsaved change{dirtyRows.length === 1 ? '' : 's'}
            </Badge>
          ) : (
            <span className="text-slate-500">All assessments synced.</span>
          )}
          {missingRubricDirty > 0 && (
            <span className="text-xs text-amber-700">
              ({missingRubricDirty} edited row{missingRubricDirty === 1 ? '' : 's'} need a rubric selected)
            </span>
          )}
        </div>

        <Button
          onClick={() => void saveAll()}
          disabled={saving || dirtyRows.length === 0}
          className="h-10 font-semibold"
        >
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
          {saving ? 'Saving…' : 'Save All Assessments'}
        </Button>
      </div>
    </div>
  );
}

export function RubricGridTab({
  role,
  userId,
  years,
  grades,
  streams,
  learningAreas,
  assignments,
}: {
  role: Role;
  userId: string;
  years: AcademicYear[];
  grades: Grade[];
  streams: Stream[];
  learningAreas: LearningArea[];
  assignments: TeacherAssignment[];
}) {
  const activeYear = years.find((y) => y.isCurrent) ?? years[0];
  const activeTerm = activeYear?.terms.find((t) => t.isCurrent)?.name ?? 'Term 1';

  const [yearId, setYearId] = useState(activeYear?._id ?? '');
  const [termName, setTermName] = useState<string>(activeTerm);
  const [gradeId, setGradeId] = useState('');
  const [streamId, setStreamId] = useState('');
  const [learningAreaId, setLearningAreaId] = useState('');
  const [assessmentType, setAssessmentType] = useState<string>('FORMATIVE');
  const [strandChoice, setStrandChoice] = useState<string>(GENERAL_STRAND);
  const [notice, setNotice] = useState<string | null>(null);
  const [hasDirtyRows, setHasDirtyRows] = useState(false);
  const [pendingAction, setPendingAction] = useState<{ run: () => void } | null>(null);

  const isAdminOrDeputy = role === 'SCHOOL_ADMIN' || role === 'DEPUTY_HEAD';
  const isTeacher = role === 'CLASS_TEACHER' || role === 'SUBJECT_TEACHER';

  // Fetch teacher assignments scoped to the selected academic year.
  const assignFetcher = useCallback(
    () => staffApi.listAssignments({ teacherId: userId, academicYearId: yearId }),
    [userId, yearId],
  );
  const { data: yearAssignRes } = useAsync(assignFetcher, Boolean(isTeacher && userId && yearId));
  const effectiveAssignments = isTeacher ? (yearAssignRes?.assignments ?? assignments) : [];

  const assignedStreamIds = new Set(effectiveAssignments.map((a) => a.streamId?._id).filter(Boolean));
  const myClassTeacherStreamIds = new Set(
    streams.filter((s) => s.classTeacher?._id === userId).map((s) => s._id),
  );

  // Filter streams & grades according to teacher RBAC
  const allowedStreams = isAdminOrDeputy
    ? streams
    : streams.filter(
        (s) =>
          assignedStreamIds.has(s._id) ||
          (role === 'CLASS_TEACHER' && myClassTeacherStreamIds.has(s._id)),
      );

  const allowedGradeIds = new Set(allowedStreams.map((s) => s.gradeId));
  const allowedGrades = isAdminOrDeputy ? grades : grades.filter((g) => allowedGradeIds.has(g._id));

  const visibleStreams = gradeId ? allowedStreams.filter((s) => s.gradeId === gradeId) : [];
  const selectedGrade = grades.find((g) => g._id === gradeId) ?? null;

  const isClassTeacherForStream = role === 'CLASS_TEACHER' && myClassTeacherStreamIds.has(streamId);
  const assignedLaIdsForStream = new Set(
    effectiveAssignments.filter((a) => a.streamId?._id === streamId).map((a) => a.learningAreaId?._id),
  );

  const visibleLearningAreas = selectedGrade
    ? learningAreas.filter((la) => {
        if (la.level !== selectedGrade.level) return false;
        if (isAdminOrDeputy || isClassTeacherForStream) return true;
        return assignedLaIdsForStream.has(la._id);
      })
    : [];

  const selectedLa = learningAreas.find((la) => la._id === learningAreaId) ?? null;
  const strandValue = strandChoice === GENERAL_STRAND ? '' : strandChoice;

  const canLoadGrid = Boolean(yearId && termName && streamId && learningAreaId);
  const fetcher = useCallback(
    () =>
      assessmentsApi.getGrid({
        academicYearId: yearId,
        termName: termName as TermName,
        streamId,
        learningAreaId,
        assessmentType: assessmentType as AssessmentType,
        strandName: strandValue,
      }),
    [yearId, termName, streamId, learningAreaId, assessmentType, strandValue],
  );
  const { data: grid, loading, error, reload } = useAsync(fetcher, canLoadGrid);

  const gridKey = grid
    ? `${grid.meta.academicYear._id}-${grid.meta.termName}-${grid.meta.stream._id}-${grid.meta.learningArea._id}-${grid.meta.assessmentType}-${grid.meta.strandName}`
    : '';

  function requestFilterChange(apply: () => void) {
    if (hasDirtyRows) {
      setPendingAction({ run: apply });
      return;
    }
    apply();
  }

  return (
    <div className="space-y-4">
      <Card className="bg-white p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1.5">
            <Label>Academic Year</Label>
            <SimpleSelect
              value={yearId}
              onValueChange={(v) =>
                requestFilterChange(() => {
                  setYearId(v);
                  setStreamId('');
                  setLearningAreaId('');
                  setStrandChoice(GENERAL_STRAND);
                })
              }
              placeholder="Select year"
              options={years.map((y) => ({ value: y._id, label: y.isCurrent ? `${y.name} (Active)` : y.name }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Term</Label>
            <SimpleSelect
              value={termName}
              onValueChange={(v) => requestFilterChange(() => setTermName(v))}
              options={TERM_NAMES.map((t) => ({ value: t, label: t }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Assessment Type</Label>
            <SimpleSelect
              value={assessmentType}
              onValueChange={(v) => requestFilterChange(() => setAssessmentType(v))}
              options={ASSESSMENT_TYPES.map((t) => ({ value: t, label: ASSESSMENT_TYPE_LABELS[t] }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Grade</Label>
            <SimpleSelect
              value={gradeId}
              onValueChange={(v) =>
                requestFilterChange(() => {
                  setGradeId(v);
                  setStreamId('');
                  setLearningAreaId('');
                  setStrandChoice(GENERAL_STRAND);
                })
              }
              placeholder="Select grade"
              options={allowedGrades.map((g) => ({ value: g._id, label: g.name }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Stream</Label>
            <SimpleSelect
              value={streamId}
              onValueChange={(v) =>
                requestFilterChange(() => {
                  setStreamId(v);
                  setLearningAreaId('');
                  setStrandChoice(GENERAL_STRAND);
                })
              }
              disabled={!gradeId}
              placeholder={gradeId ? 'Select stream' : 'Choose grade first'}
              options={visibleStreams.map((s) => ({ value: s._id, label: s.name }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Learning Area</Label>
            <SimpleSelect
              value={learningAreaId}
              onValueChange={(v) =>
                requestFilterChange(() => {
                  setLearningAreaId(v);
                  setStrandChoice(GENERAL_STRAND);
                })
              }
              disabled={!streamId}
              placeholder={streamId ? 'Select learning area' : 'Choose stream first'}
              options={visibleLearningAreas.map((la) => ({
                value: la._id,
                label: `${la.name} (${la.code})`,
              }))}
            />
          </div>
        </div>

        {selectedLa && selectedLa.strands.length > 0 && (
          <div className="mt-3 max-w-sm space-y-1.5">
            <Label>Strand (optional)</Label>
            <SimpleSelect
              value={strandChoice}
              onValueChange={(v) => requestFilterChange(() => setStrandChoice(v))}
              options={[
                { value: GENERAL_STRAND, label: 'General (Overall learning area)' },
                ...selectedLa.strands.map((s) => ({ value: s.name, label: s.name })),
              ]}
            />
          </div>
        )}
      </Card>

      {!isAdminOrDeputy && allowedStreams.length === 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          You are not currently assigned to any stream or learning area for this academic year. Ask your School Admin or Deputy Head to assign your classes.
        </div>
      )}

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

      <ErrorAlert message={error} />

      {!canLoadGrid ? (
        <Card className="items-center gap-2 bg-white py-16 text-center">
          <ClipboardCheck className="size-8 text-slate-300" />
          <p className="font-medium text-slate-900">Select a class and learning area</p>
          <p className="max-w-md text-sm text-slate-500">
            Choose an Academic Year, Term, Grade, Stream, and Learning Area above to load the CBE rubric entry grid.
          </p>
        </Card>
      ) : loading && !grid ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
          <Loader2 className="size-4 animate-spin" /> Loading rubric grid…
        </div>
      ) : grid ? (
        <GridTable
          key={gridKey}
          grid={grid}
          onDirtyChange={setHasDirtyRows}
          onSaved={(msg) => {
            setNotice(msg);
            reload();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={!!pendingAction}
        onOpenChange={(open) => !open && setPendingAction(null)}
        title="Discard unsaved rubric changes?"
        description="You have unsaved assessment entries in this grid. Switching filters now will discard those edits."
        confirmLabel="Discard Changes"
        onConfirm={async () => {
          const action = pendingAction;
          setHasDirtyRows(false);
          setPendingAction(null);
          action?.run();
        }}
      />
    </div>
  );
}
