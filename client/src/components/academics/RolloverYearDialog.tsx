'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { academicsApi, getErrorMessage } from '@/lib/api';
import { toInputDate } from '@/lib/format';
import { useAcademicStore } from '@/store/academicStore';
import { TERM_NAMES, type AcademicYear, type TermName } from '@/types';
import { ErrorAlert, FieldError } from './shared';

function bumpYearInIso(iso: string): string {
  const d = new Date(iso);
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  return toInputDate(d.toISOString());
}

function nextYearName(sourceName: string): string {
  const match = sourceName.match(/\b(20\d{2})\b/);
  if (!match) return `${sourceName} (Next)`;
  const next = Number(match[1]) + 1;
  return sourceName.replace(match[1], String(next));
}

export function RolloverYearDialog({
  open,
  onOpenChange,
  sourceYear,
  onRolledOver,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sourceYear: AcademicYear | null;
  onRolledOver: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        {open && sourceYear && (
          <RolloverForm
            key={sourceYear._id}
            sourceYear={sourceYear}
            onClose={() => onOpenChange(false)}
            onRolledOver={onRolledOver}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function RolloverForm({
  sourceYear,
  onClose,
  onRolledOver,
}: {
  sourceYear: AcademicYear;
  onClose: () => void;
  onRolledOver: () => void;
}) {
  const [newYearName, setNewYearName] = useState(() => nextYearName(sourceYear.name));
  const [terms, setTerms] = useState(() =>
    TERM_NAMES.map((n) => {
      const t = sourceYear.terms.find((x) => x.name === n)!;
      return { name: n as TermName, startDate: bumpYearInIso(t.startDate), endDate: bumpYearInIso(t.endDate) };
    }),
  );
  const [setAsActive, setSetAsActive] = useState(true);
  const [cloneAssignments, setCloneAssignments] = useState(true);
  const [errors, setErrors] = useState<{ name?: string; terms: (string | undefined)[] }>({ terms: [] });
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ yearName: string; clonedCount: number } | null>(null);

  function validate() {
    const next: { name?: string; terms: (string | undefined)[] } = { terms: [] };
    if (!newYearName.trim()) next.name = 'New year name is required';
    terms.forEach((t, i) => {
      if (!t.startDate || !t.endDate) next.terms[i] = 'Both dates are required';
      else if (t.endDate <= t.startDate) next.terms[i] = 'End date must be after start date';
      else if (i > 0 && terms[i - 1].endDate && t.startDate <= terms[i - 1].endDate) {
        next.terms[i] = `Must start after ${terms[i - 1].name} ends`;
      }
    });
    setErrors(next);
    return !next.name && next.terms.every((e) => !e);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    if (!validate()) return;
    setSaving(true);
    try {
      const res = await academicsApi.rolloverYear({
        sourceYearId: sourceYear._id,
        newYearName: newYearName.trim(),
        terms,
        setAsActive,
        cloneTeacherAssignments: cloneAssignments,
      });
      if (res.data.year.isCurrent) {
        useAcademicStore.getState().setCurrent({
          year: { _id: res.data.year._id, name: res.data.year.name },
          term: res.data.year.terms.find((t) => t.isCurrent) ?? null,
          suggestedTerm: null,
        });
      }
      setResult({
        yearName: res.data.year.name,
        clonedCount: res.data.clonedAssignmentsCount,
      });
      onRolledOver();
    } catch (err) {
      setServerError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  if (result) {
    return (
      <div className="space-y-4 py-4 text-center">
        <CheckCircle2 className="mx-auto size-12 text-emerald-600" />
        <div className="space-y-1">
          <h3 className="text-lg font-semibold text-slate-900">
            Rolled over to {result.yearName}!
          </h3>
          <p className="text-sm text-slate-600">
            {result.clonedCount > 0
              ? `Cloned ${result.clonedCount} active teacher subject assignment${result.clonedCount === 1 ? '' : 's'} into ${result.yearName}.`
              : `No active teacher assignments were cloned into ${result.yearName}.`}
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2 pt-2">
          <Button variant="outline" onClick={onClose}>
            Done
          </Button>
          <Button nativeButton={false} render={<Link href="/dashboard/students" />} className="font-semibold">
            Go to Student Promotions <ArrowRight className="size-4" />
          </Button>
        </div>
      </div>
    );
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-lg">
          <RefreshCw className="size-5 text-primary" /> Rollover from {sourceYear.name}
        </DialogTitle>
        <DialogDescription>
          Create the next academic year and optionally carry over active Junior School &amp; Primary subject-teacher assignments.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <ErrorAlert message={serverError} />

        <div className="space-y-1.5">
          <Label htmlFor="roll-name">New year name</Label>
          <Input
            id="roll-name"
            value={newYearName}
            onChange={(e) => setNewYearName(e.target.value)}
            className="h-10"
          />
          <FieldError message={errors.name} />
        </div>

        {terms.map((t, i) => (
          <fieldset key={t.name} className="space-y-2 rounded-lg border border-slate-200 p-3">
            <legend className="px-1 text-xs font-semibold text-slate-700">{t.name}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                type="date"
                value={t.startDate}
                onChange={(e) =>
                  setTerms((prev) => prev.map((x, idx) => (idx === i ? { ...x, startDate: e.target.value } : x)))
                }
                className="h-9 text-sm"
              />
              <Input
                type="date"
                value={t.endDate}
                onChange={(e) =>
                  setTerms((prev) => prev.map((x, idx) => (idx === i ? { ...x, endDate: e.target.value } : x)))
                }
                className="h-9 text-sm"
              />
            </div>
            <FieldError message={errors.terms[i]} />
          </fieldset>
        ))}

        <div className="space-y-2">
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-emerald-500"
              checked={cloneAssignments}
              onChange={(e) => setCloneAssignments(e.target.checked)}
            />
            <span>Clone active teacher subject assignments (skips inactive staff)</span>
          </label>
          <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-sm text-emerald-900">
            <input
              type="checkbox"
              className="size-4 accent-emerald-500"
              checked={setAsActive}
              onChange={(e) => setSetAsActive(e.target.checked)}
            />
            <span className="font-medium">Set {newYearName || 'new year'} as active immediately</span>
          </label>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving} className="font-semibold">
            {saving && <Loader2 className="size-4 animate-spin" />}
            Rollover Year
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
