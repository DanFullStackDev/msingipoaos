'use client';

import { useCallback, useState } from 'react';
import { BookOpen, Layers, Loader2, Pencil, Plus, Search, Sparkles, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { useAsync } from '@/hooks/useAsync';
import { academicsApi, getErrorMessage } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import {
  CURRICULUM_LEVELS,
  CURRICULUM_LEVEL_LABELS,
  SCHOOL_LEVEL_TO_CURRICULUM_LEVELS,
  type CurriculumLevel,
  type LearningArea,
} from '@/types';
import { LearningAreaDialog } from './LearningAreaDialog';
import { ConfirmDialog, ErrorAlert } from './shared';
import { StrandsSheet } from './StrandsSheet';

type LevelFilter = 'ALL' | CurriculumLevel;

export function LearningAreasTab({
  canWrite,
  canSeed,
  canDelete,
  refreshToken = 0,
  onSeeded,
}: {
  canWrite: boolean;
  canSeed: boolean;
  canDelete: boolean;
  refreshToken?: number;
  onSeeded?: () => void;
}) {
  const levelsOffered = useAuthStore((s) => s.school?.levelsOffered);
  const offeredLevels: CurriculumLevel[] = levelsOffered?.length
    ? CURRICULUM_LEVELS.filter((lvl) =>
        levelsOffered.flatMap((sl) => SCHOOL_LEVEL_TO_CURRICULUM_LEVELS[sl]).includes(lvl),
      )
    : CURRICULUM_LEVELS;

  const fetcher = useCallback(() => {
    void refreshToken;
    return academicsApi.listLearningAreas();
  }, [refreshToken]);
  const { data: learningAreas, loading, error, reload, setData } = useAsync(fetcher);

  const [levelFilter, setLevelFilter] = useState<LevelFilter>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [seeding, setSeeding] = useState(false);
  const [seedError, setSeedError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ open: boolean; learningArea: LearningArea | null }>({
    open: false,
    learningArea: null,
  });
  const [activeLaId, setActiveLaId] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<LearningArea | null>(null);

  const list = learningAreas ?? [];
  const q = searchQuery.trim().toLowerCase();
  const filtered = list.filter((la) => {
    if (levelFilter !== 'ALL' && la.level !== levelFilter) return false;
    if (!q) return true;
    return (
      la.name.toLowerCase().includes(q) ||
      la.code.toLowerCase().includes(q) ||
      la.strands.some((s) => s.name.toLowerCase().includes(q))
    );
  });
  const activeLa = activeLaId ? list.find((la) => la._id === activeLaId) ?? null : null;

  async function handleQuickSeed() {
    setSeeding(true);
    setSeedError(null);
    try {
      await academicsApi.seedCbe({ includeStarterStrands: true });
      reload();
      onSeeded?.();
    } catch (err) {
      setSeedError(getErrorMessage(err));
    } finally {
      setSeeding(false);
    }
  }

  const countFor = (filter: LevelFilter) =>
    filter === 'ALL' ? list.length : list.filter((la) => la.level === filter).length;

  function handleStrandUpdated(updated: LearningArea) {
    setData((prev) => (prev ? prev.map((la) => (la._id === updated._id ? updated : la)) : [updated]));
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-500">
          Organise subjects by CBE level with their strands and sub-strands hierarchy.
        </p>
        {canWrite && (
          <Button
            className="h-10 self-start font-semibold sm:self-auto"
            onClick={() => setDialog({ open: true, learningArea: null })}
          >
            <Plus className="size-4" /> Add learning area
          </Button>
        )}
      </div>

      {/* Level filter bar + quick search */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {(['ALL', ...offeredLevels] as LevelFilter[]).map((filter) => {
            const active = levelFilter === filter;
            const label = filter === 'ALL' ? 'All Levels' : CURRICULUM_LEVEL_LABELS[filter];
            const count = countFor(filter);
            return (
              <button
                key={filter}
                type="button"
                onClick={() => setLevelFilter(filter)}
                className={`inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 text-sm font-medium transition-colors ${
                  active
                    ? 'border-[#0F172A] bg-[#0F172A] text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span>{label}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 text-xs leading-none ${
                    active ? 'bg-emerald-500/20 text-emerald-300' : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search subject, code, or strand…"
            className="h-9 bg-white pl-9"
          />
        </div>
      </div>

      <ErrorAlert message={error ?? seedError} />

      {loading && !learningAreas ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
          <Loader2 className="size-4 animate-spin" /> Loading learning areas…
        </div>
      ) : list.length === 0 ? (
        <Card className="items-center gap-3 bg-white px-6 py-14 text-center">
          <BookOpen className="size-8 text-slate-300" />
          <p className="font-medium text-slate-900">No learning areas yet</p>
          <p className="max-w-md text-sm text-slate-500">
            Set up official KICD learning areas and starter strands in one click, or add a learning area manually.
          </p>
          {canSeed && (
            <Button onClick={() => void handleQuickSeed()} disabled={seeding} className="h-11 px-5 font-semibold">
              {seeding ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              Auto-Setup CBE Curriculum
            </Button>
          )}
        </Card>
      ) : filtered.length === 0 ? (
        <Card className="items-center gap-2 bg-white px-6 py-14 text-center">
          <BookOpen className="size-8 text-slate-300" />
          <p className="font-medium text-slate-900">
            No learning areas for {levelFilter === 'ALL' ? 'this view' : CURRICULUM_LEVEL_LABELS[levelFilter]}
          </p>
          <p className="text-sm text-slate-500">
            {canWrite
              ? 'Click “Add learning area” to create one for this level.'
              : 'Select another level to view configured learning areas.'}
          </p>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filtered.map((la) => {
            const strandCount = la.strands.length;
            const subStrandCount = la.strands.reduce((sum, s) => sum + s.subStrands.length, 0);
            const previewStrands = la.strands.slice(0, 3);
            const remaining = strandCount - previewStrands.length;

            return (
              <Card key={la._id} className="flex flex-col gap-3 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1.5">
                    <h3 className="truncate text-base font-semibold text-slate-900">{la.name}</h3>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className="font-mono text-xs">
                        {la.code}
                      </Badge>
                      <Badge variant="secondary">{CURRICULUM_LEVEL_LABELS[la.level]}</Badge>
                      {la.isCore ? (
                        <Badge className="bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">Core</Badge>
                      ) : (
                        <Badge className="bg-slate-100 text-slate-600 ring-1 ring-slate-200">Optional</Badge>
                      )}
                    </div>
                  </div>
                  {canWrite && (
                    <div className="flex shrink-0 items-center">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Edit ${la.name}`}
                        onClick={() => setDialog({ open: true, learningArea: la })}
                      >
                        <Pencil className="size-4" />
                      </Button>
                      {canDelete && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Delete ${la.name}`}
                          className="text-red-600 hover:text-red-700"
                          onClick={() => setToDelete(la)}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                <div className="space-y-2 border-t border-slate-100 pt-3">
                  <p className="text-xs text-slate-500">
                    {strandCount} strand{strandCount === 1 ? '' : 's'} · {subStrandCount} sub-strand
                    {subStrandCount === 1 ? '' : 's'}
                  </p>
                  {previewStrands.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {previewStrands.map((s) => (
                        <span
                          key={s._id}
                          className="rounded-md bg-slate-100 px-2 py-0.5 text-xs text-slate-700"
                        >
                          {s.name}
                        </span>
                      ))}
                      {remaining > 0 && (
                        <span className="rounded-md bg-slate-50 px-2 py-0.5 text-xs text-slate-500">
                          +{remaining} more
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="mt-auto pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9 w-full font-medium sm:w-auto"
                    onClick={() => setActiveLaId(la._id)}
                  >
                    <Layers className="size-4 text-primary" />
                    {canWrite ? 'Manage Strands' : 'View Strands'}
                  </Button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <LearningAreaDialog
        open={dialog.open}
        learningArea={dialog.learningArea}
        defaultLevel={levelFilter === 'ALL' ? undefined : levelFilter}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        onSaved={reload}
      />

      <StrandsSheet
        learningArea={activeLa}
        open={!!activeLa}
        onOpenChange={(open) => {
          if (!open) setActiveLaId(null);
        }}
        canWrite={canWrite}
        onUpdated={handleStrandUpdated}
      />

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(open) => !open && setToDelete(null)}
        title={`Delete “${toDelete?.name ?? ''}”?`}
        description="This permanently removes the learning area and all its strands and sub-strands."
        onConfirm={async () => {
          const targetId = toDelete!._id;
          await academicsApi.deleteLearningArea(targetId);
          if (activeLaId === targetId) setActiveLaId(null);
          reload();
        }}
      />
    </div>
  );
}
