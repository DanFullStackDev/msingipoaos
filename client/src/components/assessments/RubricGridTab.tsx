'use client';

import { useCallback, useState } from 'react';
import { CheckCircle2, ClipboardCheck, Loader2, Save, X } from 'lucide-react';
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
import { assessmentsApi, getErrorMessage } from '@/lib/api';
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
}: {
  grid: AssessmentGridResponse;
  onSaved: (message: string) => void;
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

  const updateRow = (studentId: string, patch: Partial<Omit<DraftRow, 'dirty'>>) => {
    setDrafts((prev) => ({
      ...prev,
      [studentId]: { ...prev[studentId], ...patch, dirty: true },
    }));
  };

  const dirtyRows = grid.rows
    .map((r) => ({ studentId: r.student._id, draft: drafts[r.student._id] }))
    .filter((x) => x.draft?.dirty && x.draft.rubric !== '');

  const missingRubricDirty = grid.rows.filter(
    (r) => drafts[r.student._id]?.dirty && !drafts[r.student._id]?.rubric,
  ).length;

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
      <ErrorAlert message={saveError} />

      <Card className="overflow-hidden bg-white p-0">
        {grid.rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center">
            <ClipboardCheck className="size-8 text-slate-300" />
            <p className="font-medium text-slate-900">No active learners in this stream</p>
            <p className="text-sm text-slate-500">Admit learners into {grid.meta.grade.name} {grid.meta.stream.name} first.</p>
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
              {grid.rows.map(({ student }) => {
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
                  <TableRow key={student._id} className={draft.dirty ? 'bg-emerald-50/30' : ''}>
                    <TableCell className="font-mono text-xs font-medium text-slate-700">
                      {student.admissionNumber}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium text-slate-900">{name}</div>
                      {student.upi && <div className="font-mono text-[11px] text-slate-500">UPI: {student.upi}</div>}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1.5">
                        {CBE_RUBRICS.map((code) => {
                          const active = draft.rubric === code;
                          return (
                            <button
                              key={code}
                              type="button"
                              title={RUBRIC_LABELS[code]}
                              onClick={() => updateRow(student._id, { rubric: code })}
                              className={`h-9 w-11 rounded-md border text-xs font-bold transition-colors ${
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
                        value={draft.scorePercentage}
                        onChange={(e) => updateRow(student._id, { scorePercentage: e.target.value })}
                        placeholder="0–100"
                        className="h-9"
                      />
                    </TableCell>
                    <TableCell>
                      <Input
                        value={draft.teacherRemark}
                        onChange={(e) => updateRow(student._id, { teacherRemark: e.target.value })}
                        placeholder="Short observation…"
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

  const isAdminOrDeputy = role === 'SCHOOL_ADMIN' || role === 'DEPUTY_HEAD';
  const assignedStreamIds = new Set(assignments.map((a) => a.streamId?._id).filter(Boolean));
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
    assignments.filter((a) => a.streamId?._id === streamId).map((a) => a.learningAreaId?._id),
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

  return (
    <div className="space-y-4">
      <Card className="bg-white p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1.5">
            <Label>Academic Year</Label>
            <SimpleSelect
              value={yearId}
              onValueChange={setYearId}
              placeholder="Select year"
              options={years.map((y) => ({ value: y._id, label: y.isCurrent ? `${y.name} (Active)` : y.name }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Term</Label>
            <SimpleSelect
              value={termName}
              onValueChange={setTermName}
              options={TERM_NAMES.map((t) => ({ value: t, label: t }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Assessment Type</Label>
            <SimpleSelect
              value={assessmentType}
              onValueChange={setAssessmentType}
              options={ASSESSMENT_TYPES.map((t) => ({ value: t, label: ASSESSMENT_TYPE_LABELS[t] }))}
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
                setStrandChoice(GENERAL_STRAND);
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
                setStrandChoice(GENERAL_STRAND);
              }}
              disabled={!gradeId}
              placeholder={gradeId ? 'Select stream' : 'Choose grade first'}
              options={visibleStreams.map((s) => ({ value: s._id, label: s.name }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Learning Area</Label>
            <SimpleSelect
              value={learningAreaId}
              onValueChange={(v) => {
                setLearningAreaId(v);
                setStrandChoice(GENERAL_STRAND);
              }}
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
              onValueChange={setStrandChoice}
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
          onSaved={(msg) => {
            setNotice(msg);
            reload();
          }}
        />
      ) : null}
    </div>
  );
}
