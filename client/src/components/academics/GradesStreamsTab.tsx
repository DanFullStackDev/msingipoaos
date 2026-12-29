'use client';

import { useCallback, useState } from 'react';
import { AlertTriangle, CheckCircle2, Layers, Loader2, Pencil, Plus, Sparkles, Trash2, User, Users } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAsync } from '@/hooks/useAsync';
import { academicsApi, getErrorMessage } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import {
  CURRICULUM_LEVELS,
  CURRICULUM_LEVEL_HINTS,
  CURRICULUM_LEVEL_LABELS,
  GRADE_CATALOG_OPTIONS,
  SCHOOL_LEVEL_TO_CURRICULUM_LEVELS,
  type Grade,
  type Stream,
} from '@/types';
import { AddGradeDialog } from './AddGradeDialog';
import { BulkStreamsDialog } from './BulkStreamsDialog';
import { ConfirmDialog, ErrorAlert } from './shared';
import { StreamDialog } from './StreamDialog';

function SeedButton({
  prominent,
  seeding,
  onSeed,
}: {
  prominent?: boolean;
  seeding: boolean;
  onSeed: () => void;
}) {
  return (
    <Button
      onClick={onSeed}
      disabled={seeding}
      variant={prominent ? 'default' : 'outline'}
      className={prominent ? 'h-12 px-6 text-base font-semibold' : 'h-10'}
    >
      {seeding ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
      {prominent ? 'Auto-Setup CBE Curriculum' : 'Re-run CBE setup'}
    </Button>
  );
}

export function GradesStreamsTab({
  canWrite,
  canSeed,
  canDelete,
  refreshToken = 0,
  onChanged,
}: {
  canWrite: boolean;
  canSeed: boolean;
  canDelete: boolean;
  refreshToken?: number;
  onChanged?: () => void;
}) {
  const levelsOffered = useAuthStore((s) => s.school?.levelsOffered);

  const fetcher = useCallback(async () => {
    void refreshToken;
    const [grades, streams, teachers] = await Promise.all([
      academicsApi.listGrades(),
      academicsApi.listStreams(),
      canWrite ? academicsApi.listTeachers() : Promise.resolve([]),
    ]);
    return { grades, streams, teachers };
  }, [canWrite, refreshToken]);
  const { data, loading, error, reload } = useAsync(fetcher);

  const [seeding, setSeeding] = useState(false);
  const [creatingMainGradeId, setCreatingMainGradeId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ open: boolean; stream: Stream | null; gradeId?: string }>({
    open: false,
    stream: null,
  });
  const [bulkOpen, setBulkOpen] = useState(false);
  const [addGradeOpen, setAddGradeOpen] = useState(false);
  const [toDelete, setToDelete] = useState<Stream | null>(null);

  async function seed() {
    setSeeding(true);
    setActionError(null);
    setNotice(null);
    try {
      const res = await academicsApi.seedCbe({ includeStarterStrands: true });
      const { grades, learningAreas, strandsAdded = 0 } = res.data;
      setNotice(
        grades.created + learningAreas.created + strandsAdded === 0
          ? 'Your CBE curriculum was already set up — nothing new to add.'
          : `Added ${grades.created} grade${grades.created === 1 ? '' : 's'}, ${learningAreas.created} learning area${learningAreas.created === 1 ? '' : 's'}, and ${strandsAdded} KICD starter strand${strandsAdded === 1 ? '' : 's'}.`,
      );
      reload();
      onChanged?.();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setSeeding(false);
    }
  }

  async function quickCreateMainStream(grade: Grade) {
    setCreatingMainGradeId(grade._id);
    setActionError(null);
    try {
      await academicsApi.createStream({ gradeId: grade._id, name: 'Main', capacity: 40 });
      setNotice(`Created "${grade.name} Main" stream.`);
      reload();
      onChanged?.();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setCreatingMainGradeId(null);
    }
  }

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
        <Loader2 className="size-4 animate-spin" /> Loading grades…
      </div>
    );
  }

  const grades = data?.grades ?? [];
  const streams = data?.streams ?? [];
  const teachers = data?.teachers ?? [];
  const streamsByGrade = new Map<string, Stream[]>();
  streams.forEach((s) => streamsByGrade.set(s.gradeId, [...(streamsByGrade.get(s.gradeId) ?? []), s]));

  const existingGradeNames = new Set(grades.map((g) => g.name));
  const allowedLevels = levelsOffered?.length
    ? new Set(levelsOffered.flatMap((sl) => SCHOOL_LEVEL_TO_CURRICULUM_LEVELS[sl]))
    : new Set(CURRICULUM_LEVELS);
  const availableGrades = GRADE_CATALOG_OPTIONS.filter(
    (g) => allowedLevels.has(g.level) && !existingGradeNames.has(g.name),
  );

  return (
    <div className="space-y-4">
      <ErrorAlert message={error ?? actionError} />
      {notice && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <CheckCircle2 className="size-4 shrink-0" /> {notice}
        </div>
      )}

      {grades.length === 0 ? (
        <Card className="items-center gap-3 bg-white px-6 py-14 text-center">
          <span className="flex size-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <Sparkles className="size-7" />
          </span>
          <h3 className="text-lg font-semibold text-slate-900">Set up your CBE curriculum in one click</h3>
          <p className="max-w-md text-sm text-slate-500">
            We’ll create the grades for the levels your school offers (PP1 – Grade 9) and the official KICD learning areas
            for each level. Safe to run more than once.
          </p>
          {canSeed ? (
            <div className="flex flex-wrap justify-center gap-2">
              <SeedButton prominent seeding={seeding} onSeed={() => void seed()} />
              {availableGrades.length > 0 && (
                <Button variant="outline" className="h-12 px-5" onClick={() => setAddGradeOpen(true)}>
                  <Plus className="size-4" /> Add Grade
                </Button>
              )}
            </div>
          ) : (
            <p className="text-sm font-medium text-amber-700">Ask your School Admin to run the CBE setup.</p>
          )}
        </Card>
      ) : (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-slate-500">
              {grades.length} grades · {streams.length} stream{streams.length === 1 ? '' : 's'}
            </p>
            <div className="flex flex-wrap gap-2">
              {canSeed && <SeedButton seeding={seeding} onSeed={() => void seed()} />}
              {canWrite && availableGrades.length > 0 && (
                <Button variant="outline" className="h-10" onClick={() => setAddGradeOpen(true)}>
                  <Plus className="size-4" /> Add Grade
                </Button>
              )}
              {canWrite && (
                <Button variant="outline" className="h-10" onClick={() => setBulkOpen(true)}>
                  <Layers className="size-4 text-primary" /> Bulk Create Streams
                </Button>
              )}
              {canWrite && (
                <Button className="h-10 font-semibold" onClick={() => setDialog({ open: true, stream: null })}>
                  <Plus className="size-4" /> Add stream
                </Button>
              )}
            </div>
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            {CURRICULUM_LEVELS.map((level) => {
              const levelGrades = grades.filter((g: Grade) => g.level === level);
              if (levelGrades.length === 0) return null;
              return (
                <Card key={level} className="gap-0 bg-white p-0">
                  <div className="flex items-center justify-between border-b border-slate-100 bg-slate-50/70 px-4 py-3">
                    <div>
                      <h3 className="font-semibold text-slate-900">{CURRICULUM_LEVEL_LABELS[level]}</h3>
                      <p className="text-xs text-slate-500">{CURRICULUM_LEVEL_HINTS[level]}</p>
                    </div>
                    <Badge variant="secondary">{levelGrades.length} grades</Badge>
                  </div>

                  <ul className="divide-y divide-slate-100">
                    {levelGrades.map((grade) => {
                      const gStreams = streamsByGrade.get(grade._id) ?? [];
                      return (
                        <li key={grade._id} className="space-y-2 p-4">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-slate-900">{grade.name}</span>
                            {canWrite && (
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-8 text-emerald-700 hover:text-emerald-800"
                                onClick={() => setDialog({ open: true, stream: null, gradeId: grade._id })}
                              >
                                <Plus className="size-3.5" /> Stream
                              </Button>
                            )}
                          </div>

                          {gStreams.length === 0 ? (
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-900">
                              <span className="inline-flex items-center gap-1.5">
                                <AlertTriangle className="size-3.5 shrink-0 text-amber-600" />
                                No streams yet — add at least one stream before admitting learners.
                              </span>
                              {canWrite && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-7 border-amber-300 bg-white text-xs text-amber-900 hover:bg-amber-100"
                                  disabled={creatingMainGradeId === grade._id}
                                  onClick={() => void quickCreateMainStream(grade)}
                                >
                                  {creatingMainGradeId === grade._id && <Loader2 className="size-3 animate-spin" />}
                                  + Create &apos;Main&apos; stream
                                </Button>
                              )}
                            </div>
                          ) : (
                            <ul className="space-y-1.5">
                              {gStreams.map((s) => {
                                const count = s.activeStudentCount ?? 0;
                                const ratio = s.capacity > 0 ? count / s.capacity : 0;
                                const occupancyColor =
                                  ratio >= 1
                                    ? 'text-red-700 font-semibold'
                                    : ratio >= 0.9
                                      ? 'text-amber-700 font-medium'
                                      : 'text-slate-600';
                                return (
                                  <li
                                    key={s._id}
                                    className="flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-2"
                                  >
                                    <div className="min-w-0 flex-1">
                                      <p className="text-sm font-medium text-slate-900">
                                        {grade.name} {s.name}
                                      </p>
                                      <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                                        <span className="inline-flex items-center gap-1">
                                          <User className="size-3" />
                                          {s.classTeacher ? (
                                            <>
                                              {s.classTeacher.firstName} {s.classTeacher.lastName}
                                              {s.classTeacher.isActive === false && (
                                                <Badge className="bg-amber-100 px-1.5 py-0 text-[10px] text-amber-800 ring-1 ring-amber-300">
                                                  Inactive
                                                </Badge>
                                              )}
                                            </>
                                          ) : (
                                            <span className="text-amber-600">No class teacher</span>
                                          )}
                                        </span>
                                        <span className={`inline-flex items-center gap-1 ${occupancyColor}`}>
                                          <Users className="size-3" /> {count} / {s.capacity} learners
                                        </span>
                                      </p>
                                    </div>
                                    {canWrite && (
                                      <div className="flex shrink-0">
                                        <Button
                                          variant="ghost"
                                          size="icon-sm"
                                          aria-label={`Edit ${s.name}`}
                                          onClick={() => setDialog({ open: true, stream: s })}
                                        >
                                          <Pencil className="size-4" />
                                        </Button>
                                        {canDelete && (
                                          <Button
                                            variant="ghost"
                                            size="icon-sm"
                                            aria-label={`Delete ${s.name}`}
                                            className="text-red-600 hover:text-red-700"
                                            onClick={() => setToDelete(s)}
                                          >
                                            <Trash2 className="size-4" />
                                          </Button>
                                        )}
                                      </div>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </Card>
              );
            })}
          </div>
        </>
      )}

      <StreamDialog
        open={dialog.open}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        grades={grades}
        teachers={teachers}
        stream={dialog.stream}
        defaultGradeId={dialog.gradeId}
        onSaved={() => {
          reload();
          onChanged?.();
        }}
      />

      <BulkStreamsDialog
        open={bulkOpen}
        onOpenChange={setBulkOpen}
        grades={grades}
        onCreated={(msg) => {
          setNotice(msg);
          reload();
          onChanged?.();
        }}
      />

      <AddGradeDialog
        open={addGradeOpen}
        onOpenChange={setAddGradeOpen}
        availableGrades={availableGrades}
        onCreated={(name) => {
          setNotice(`Added grade "${name}".`);
          reload();
          onChanged?.();
        }}
      />

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(open) => !open && setToDelete(null)}
        title={`Delete stream “${toDelete?.name ?? ''}”?`}
        description="Only streams with no linked students, assignments, attendance, or assessments can be deleted."
        onConfirm={async () => {
          await academicsApi.deleteStream(toDelete!._id);
          reload();
          onChanged?.();
        }}
      />
    </div>
  );
}
