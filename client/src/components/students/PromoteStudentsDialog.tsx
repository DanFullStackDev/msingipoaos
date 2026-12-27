'use client';

import { useState } from 'react';
import { ArrowRight, GraduationCap, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { ErrorAlert, FieldError, SimpleSelect } from '@/components/academics/shared';
import { getErrorMessage, studentsApi } from '@/lib/api';
import type { Grade, PromoteStudentsResult, Stream } from '@/types';

export function PromoteStudentsDialog({
  open,
  onOpenChange,
  grades,
  streams,
  selectedIds,
  onPromoted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  grades: Grade[];
  streams: Stream[];
  selectedIds: string[];
  onPromoted: (result: PromoteStudentsResult, message: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        {open && (
          <PromoteStudentsForm
            grades={grades}
            streams={streams}
            selectedIds={selectedIds}
            onClose={() => onOpenChange(false)}
            onPromoted={onPromoted}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PromoteStudentsForm({
  grades,
  streams,
  selectedIds,
  onClose,
  onPromoted,
}: {
  grades: Grade[];
  streams: Stream[];
  selectedIds: string[];
  onClose: () => void;
  onPromoted: (result: PromoteStudentsResult, message: string) => void;
}) {
  const [scope, setScope] = useState<'SELECTED' | 'STREAM'>(selectedIds.length > 0 ? 'SELECTED' : 'STREAM');
  const [action, setAction] = useState<'PROMOTE' | 'GRADUATE'>('PROMOTE');
  const [sourceGradeId, setSourceGradeId] = useState('');
  const [sourceStreamId, setSourceStreamId] = useState('');
  const [streamCount, setStreamCount] = useState<number | null>(null);
  const [loadingCount, setLoadingCount] = useState(false);

  const [targetGradeId, setTargetGradeId] = useState('');
  const [targetStreamId, setTargetStreamId] = useState('');
  const [allowSkip, setAllowSkip] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const sourceStreams = sourceGradeId ? streams.filter((s) => s.gradeId === sourceGradeId) : [];
  const targetStreams = targetGradeId ? streams.filter((s) => s.gradeId === targetGradeId) : [];

  const targetGrade = grades.find((g) => g._id === targetGradeId);
  const targetStream = streams.find((s) => s._id === targetStreamId);
  const sourceGrade = grades.find((g) => g._id === sourceGradeId);
  const sourceStream = streams.find((s) => s._id === sourceStreamId);

  function handleSourceGradeChange(next: string) {
    setSourceGradeId(next);
    setSourceStreamId('');
    setStreamCount(null);
  }

  async function handleSourceStreamChange(next: string) {
    setSourceStreamId(next);
    setStreamCount(null);
    if (!next) return;
    setLoadingCount(true);
    try {
      const res = await studentsApi.list({ streamId: next, status: 'ACTIVE', limit: 1 });
      setStreamCount(res.pagination.total);
    } catch {
      setStreamCount(null);
    } finally {
      setLoadingCount(false);
    }
  }

  function handleTargetGradeChange(next: string) {
    setTargetGradeId(next);
    setTargetStreamId('');
  }

  const affectedCount = scope === 'SELECTED' ? selectedIds.length : streamCount;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);

    const next: Record<string, string> = {};
    if (scope === 'STREAM') {
      if (!sourceGradeId) next.sourceGradeId = 'Select a source grade';
      if (!sourceStreamId) next.sourceStreamId = 'Select a source stream';
    } else if (selectedIds.length === 0) {
      next.scope = 'No students selected';
    }

    if (action === 'PROMOTE') {
      if (!targetGradeId) next.targetGradeId = 'Select a target grade';
      if (!targetStreamId) next.targetStreamId = 'Select a target stream';
      if (scope === 'STREAM' && sourceStreamId && sourceStreamId === targetStreamId) {
        next.targetStreamId = 'Target stream must differ from source stream';
      }
    }

    setErrors(next);
    if (Object.keys(next).length) return;

    setSubmitting(true);
    try {
      const res = await studentsApi.promote({
        action,
        ...(scope === 'SELECTED' ? { studentIds: selectedIds } : { sourceStreamId }),
        ...(action === 'PROMOTE' ? { targetGradeId, targetStreamId, allowSkip } : {}),
      });
      onPromoted(res.data, res.message);
      onClose();
    } catch (err) {
      setServerError(getErrorMessage(err));
      setSubmitting(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="text-lg">Promote or graduate students</DialogTitle>
        <DialogDescription>
          Move active learners to the next grade/stream (e.g. Grade 6 → Grade 7) or graduate Grade 9 learners.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <ErrorAlert message={serverError} />

        {/* Scope selector */}
        <div className="space-y-1.5">
          <Label>Who to update</Label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={() => setScope('SELECTED')}
              className={`h-10 rounded-lg border px-3 text-sm font-medium transition-colors disabled:opacity-50 ${
                scope === 'SELECTED'
                  ? 'border-[#0F172A] bg-[#0F172A] text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Selected ({selectedIds.length})
            </button>
            <button
              type="button"
              onClick={() => setScope('STREAM')}
              className={`h-10 rounded-lg border px-3 text-sm font-medium transition-colors ${
                scope === 'STREAM'
                  ? 'border-[#0F172A] bg-[#0F172A] text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Entire stream
            </button>
          </div>
          <FieldError message={errors.scope} />
        </div>

        {scope === 'STREAM' && (
          <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="promo-src-grade">Source grade</Label>
              <SimpleSelect
                id="promo-src-grade"
                value={sourceGradeId}
                onValueChange={handleSourceGradeChange}
                placeholder="Select grade"
                options={grades.map((g) => ({ value: g._id, label: g.name }))}
              />
              <FieldError message={errors.sourceGradeId} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="promo-src-stream">Source stream</Label>
              <SimpleSelect
                id="promo-src-stream"
                value={sourceStreamId}
                onValueChange={(v) => void handleSourceStreamChange(v)}
                disabled={!sourceGradeId}
                placeholder={sourceGradeId ? 'Select stream' : 'Choose grade first'}
                options={sourceStreams.map((s) => ({ value: s._id, label: s.name }))}
              />
              <FieldError message={errors.sourceStreamId} />
            </div>
          </div>
        )}

        {/* Action selector */}
        <div className="space-y-1.5">
          <Label>Action</Label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setAction('PROMOTE')}
              className={`flex h-10 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors ${
                action === 'PROMOTE'
                  ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <ArrowRight className="size-4" /> Promote
            </button>
            <button
              type="button"
              onClick={() => setAction('GRADUATE')}
              className={`flex h-10 items-center justify-center gap-1.5 rounded-lg border px-3 text-sm font-medium transition-colors ${
                action === 'GRADUATE'
                  ? 'border-amber-500 bg-amber-50 text-amber-800'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <GraduationCap className="size-4" /> Graduate
            </button>
          </div>
        </div>

        {action === 'PROMOTE' && (
          <div className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="promo-tgt-grade">Target grade</Label>
                <SimpleSelect
                  id="promo-tgt-grade"
                  value={targetGradeId}
                  onValueChange={handleTargetGradeChange}
                  placeholder="Select grade"
                  options={grades.map((g) => ({ value: g._id, label: g.name }))}
                />
                <FieldError message={errors.targetGradeId} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="promo-tgt-stream">Target stream</Label>
                <SimpleSelect
                  id="promo-tgt-stream"
                  value={targetStreamId}
                  onValueChange={setTargetStreamId}
                  disabled={!targetGradeId}
                  placeholder={targetGradeId ? 'Select stream' : 'Choose grade first'}
                  options={targetStreams.map((s) => ({
                    value: s._id,
                    label: `${s.name} (Capacity: ${s.capacity})`,
                  }))}
                />
                <FieldError message={errors.targetStreamId} />
              </div>
            </div>
            <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700 hover:bg-slate-50">
              <input
                type="checkbox"
                className="size-4 accent-emerald-500"
                checked={allowSkip}
                onChange={(e) => setAllowSkip(e.target.checked)}
              />
              <span>Allow non-sequential grade override (skip or repeat grade)</span>
            </label>
          </div>
        )}

        {/* Confirmation summary */}
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          {loadingCount ? (
            <span className="inline-flex items-center gap-2">
              <Loader2 className="size-4 animate-spin" /> Counting active learners…
            </span>
          ) : affectedCount === null ? (
            <span>Select a source stream to preview how many active learners will be affected.</span>
          ) : affectedCount === 0 ? (
            <span>No active learners found for this selection.</span>
          ) : action === 'GRADUATE' ? (
            <span>
              <strong>{affectedCount}</strong> active learner{affectedCount === 1 ? '' : 's'}{' '}
              {scope === 'STREAM' && sourceGrade && sourceStream
                ? `from ${sourceGrade.name} ${sourceStream.name}`
                : ''}{' '}
              will be marked as <strong>GRADUATED</strong>.
            </span>
          ) : (
            <span>
              <strong>{affectedCount}</strong> active learner{affectedCount === 1 ? '' : 's'}{' '}
              {scope === 'STREAM' && sourceGrade && sourceStream
                ? `from ${sourceGrade.name} ${sourceStream.name}`
                : ''}{' '}
              will be promoted
              {targetGrade && targetStream ? (
                <>
                  {' '}
                  to <strong>{targetGrade.name} {targetStream.name}</strong>
                </>
              ) : (
                ''
              )}
              .
            </span>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={submitting || affectedCount === 0}
            variant={action === 'GRADUATE' ? 'destructive' : 'default'}
          >
            {submitting && <Loader2 className="size-4 animate-spin" />}
            {action === 'GRADUATE' ? 'Confirm Graduation' : 'Confirm Promotion'}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
