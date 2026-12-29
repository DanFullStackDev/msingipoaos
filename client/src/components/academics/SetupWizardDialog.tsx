'use client';

import { useState } from 'react';
import { ArrowRight, CheckCircle2, Layers, Loader2, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { academicsApi, getErrorMessage } from '@/lib/api';
import { useAcademicStore } from '@/store/academicStore';
import type { TermName } from '@/types';
import { ErrorAlert } from './shared';
import type { SetupChecklistStatus } from './SetupChecklist';

interface TermDraft {
  name: TermName;
  startDate: string;
  endDate: string;
}

function defaultTerms(year: number): TermDraft[] {
  return [
    { name: 'Term 1', startDate: `${year}-01-06`, endDate: `${year}-04-04` },
    { name: 'Term 2', startDate: `${year}-04-28`, endDate: `${year}-08-01` },
    { name: 'Term 3', startDate: `${year}-08-25`, endDate: `${year}-10-31` },
  ];
}

const STREAM_PRESETS = [
  { label: 'Main', value: 'Main' },
  { label: 'North, South', value: 'North, South' },
  { label: 'East, West, North', value: 'East, West, North' },
  { label: 'A, B', value: 'A, B' },
];

export function SetupWizardDialog({
  open,
  onOpenChange,
  canSeed,
  status,
  onCompleted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canSeed: boolean;
  status: SetupChecklistStatus;
  onCompleted: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        {open && (
          <SetupWizardBody
            canSeed={canSeed}
            status={status}
            onClose={() => onOpenChange(false)}
            onCompleted={onCompleted}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function SetupWizardBody({
  canSeed,
  status,
  onClose,
  onCompleted,
}: {
  canSeed: boolean;
  status: SetupChecklistStatus;
  onClose: () => void;
  onCompleted: () => void;
}) {
  const initialStep = !status.hasActiveYear ? 1 : !status.hasGradesAndAreas ? 2 : 3;
  const [step, setStep] = useState<1 | 2 | 3>(initialStep);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 1 — Academic Year
  const currentCalYear = new Date().getFullYear();
  const [yearName, setYearName] = useState(String(currentCalYear));
  const [terms, setTerms] = useState<TermDraft[]>(() => defaultTerms(currentCalYear));
  const [datesEdited, setDatesEdited] = useState(false);
  const [setAsActive, setSetAsActive] = useState(true);
  const [yearDone, setYearDone] = useState(status.hasActiveYear);

  // Step 2 — CBE Curriculum
  const [includeStarterStrands, setIncludeStarterStrands] = useState(true);
  const [seedSummary, setSeedSummary] = useState<string | null>(
    status.hasGradesAndAreas ? 'Grades and learning areas are already configured.' : null,
  );

  // Step 3 — Bulk Streams
  const [streamNamesInput, setStreamNamesInput] = useState('North, South');
  const [capacity, setCapacity] = useState('40');
  const [doneMessage, setDoneMessage] = useState<string | null>(null);

  function handleYearNameChange(val: string) {
    setYearName(val);
    if (!datesEdited) {
      const match = val.match(/\b(20\d{2})\b/);
      if (match) setTerms(defaultTerms(Number(match[1])));
    }
  }

  async function submitStep1() {
    if (yearDone) {
      setStep(2);
      return;
    }
    setError(null);
    if (!yearName.trim()) {
      setError('Enter an academic year name.');
      return;
    }
    setBusy(true);
    try {
      const created = await academicsApi.createYear({
        name: yearName.trim(),
        terms,
        setAsActive,
      });
      if (created.isCurrent) {
        useAcademicStore.getState().setCurrent({
          year: { _id: created._id, name: created.name },
          term: created.terms.find((t) => t.isCurrent) ?? null,
          suggestedTerm: null,
        });
      }
      setYearDone(true);
      setStep(2);
      onCompleted();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitStep2() {
    if (!canSeed) {
      setStep(3);
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await academicsApi.seedCbe({ includeStarterStrands });
      const { grades, learningAreas, strandsAdded = 0 } = res.data;
      setSeedSummary(
        `Added ${grades.created} grade${grades.created === 1 ? '' : 's'}, ${learningAreas.created} learning area${learningAreas.created === 1 ? '' : 's'}, and ${strandsAdded} starter strand${strandsAdded === 1 ? '' : 's'}.`,
      );
      setStep(3);
      onCompleted();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  async function submitStep3() {
    const names = streamNamesInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const cap = Number(capacity);
    if (names.length === 0) {
      setError('Enter at least one stream name.');
      return;
    }
    if (!Number.isInteger(cap) || cap < 1 || cap > 200) {
      setError('Capacity must be a whole number from 1 to 200.');
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await academicsApi.bulkCreateStreams({ streamNames: names, capacity: cap });
      setDoneMessage(res.message);
      onCompleted();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-lg">
          <Sparkles className="size-5 text-primary" /> 60-Second School Setup Wizard
        </DialogTitle>
        <DialogDescription>
          Step {step} of 3 — Set up your academic year, CBE curriculum, and class streams.
        </DialogDescription>
      </DialogHeader>

      <div className="flex items-center gap-2 text-xs font-semibold">
        {[1, 2, 3].map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => !busy && setStep(n as 1 | 2 | 3)}
            className={`flex-1 rounded-full py-1.5 transition-colors ${
              step === n
                ? 'bg-[#0F172A] text-white'
                : n < step
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-slate-100 text-slate-500'
            }`}
          >
            {n === 1 ? '1. Year & Terms' : n === 2 ? '2. CBE Curriculum' : '3. Bulk Streams'}
          </button>
        ))}
      </div>

      <ErrorAlert message={error} />

      {doneMessage ? (
        <div className="space-y-4 py-4 text-center">
          <CheckCircle2 className="mx-auto size-12 text-emerald-600" />
          <div className="space-y-1">
            <h3 className="text-lg font-semibold text-slate-900">Your school is ready!</h3>
            <p className="text-sm text-slate-600">{doneMessage}</p>
          </div>
          <Button onClick={onClose} className="h-10 font-semibold">
            Finish &amp; Return to Academics
          </Button>
        </div>
      ) : step === 1 ? (
        <div className="space-y-4">
          {yearDone ? (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
              <CheckCircle2 className="size-4 shrink-0" /> Active academic year is already configured.
            </div>
          ) : (
            <>
              <div className="space-y-1.5">
                <Label htmlFor="wiz-year-name">Academic Year</Label>
                <Input
                  id="wiz-year-name"
                  value={yearName}
                  onChange={(e) => handleYearNameChange(e.target.value)}
                  className="h-10"
                />
              </div>

              <div className="space-y-2">
                {terms.map((t, i) => (
                  <div key={t.name} className="grid items-center gap-2 rounded-lg border border-slate-200 p-2.5 sm:grid-cols-3">
                    <span className="text-sm font-medium text-slate-800">{t.name}</span>
                    <Input
                      type="date"
                      value={t.startDate}
                      onChange={(e) => {
                        setDatesEdited(true);
                        setTerms((prev) => prev.map((x, idx) => (idx === i ? { ...x, startDate: e.target.value } : x)));
                      }}
                      className="h-9 text-xs"
                    />
                    <Input
                      type="date"
                      value={t.endDate}
                      onChange={(e) => {
                        setDatesEdited(true);
                        setTerms((prev) => prev.map((x, idx) => (idx === i ? { ...x, endDate: e.target.value } : x)));
                      }}
                      className="h-9 text-xs"
                    />
                  </div>
                ))}
              </div>

              <label className="flex cursor-pointer items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-3 py-2 text-sm text-emerald-900">
                <input
                  type="checkbox"
                  className="size-4 accent-emerald-500"
                  checked={setAsActive}
                  onChange={(e) => setSetAsActive(e.target.checked)}
                />
                <span className="font-medium">Set as active academic year immediately</span>
              </label>
            </>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" onClick={onClose} disabled={busy}>
              Close
            </Button>
            <Button onClick={() => void submitStep1()} disabled={busy} className="font-semibold">
              {busy && <Loader2 className="size-4 animate-spin" />}
              {yearDone ? 'Continue to CBE Setup' : 'Save & Continue'}
              <ArrowRight className="size-4" />
            </Button>
          </div>
        </div>
      ) : step === 2 ? (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Automatically create all CBE grades (PP1 – Grade 9) and official KICD learning areas matching your school’s offered levels.
          </p>

          {seedSummary && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
              <CheckCircle2 className="size-4 shrink-0" /> {seedSummary}
            </div>
          )}

          {canSeed ? (
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-emerald-500"
                checked={includeStarterStrands}
                onChange={(e) => setIncludeStarterStrands(e.target.checked)}
              />
              <span>
                <strong className="text-slate-900">Include official KICD starter strands &amp; sub-strands</strong>
                <span className="block text-xs text-slate-500">
                  Pre-fills core strands non-destructively so teachers can start assessing immediately.
                </span>
              </span>
            </label>
          ) : (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              Only the School Admin can run initial CBE curriculum seeding. You can continue to create streams.
            </p>
          )}

          <div className="flex justify-between gap-2 pt-2">
            <Button variant="outline" onClick={() => setStep(1)} disabled={busy}>
              Back
            </Button>
            <Button onClick={() => void submitStep2()} disabled={busy} className="font-semibold">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              {canSeed ? 'Auto-Setup & Continue' : 'Continue to Streams'}
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Bulk-create streams across every grade in one click. Existing streams are safely skipped.
          </p>

          <div className="flex flex-wrap gap-1.5">
            {STREAM_PRESETS.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => setStreamNamesInput(p.value)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  streamNamesInput.trim() === p.value
                    ? 'border-[#0F172A] bg-[#0F172A] text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="wiz-streams">Stream names (comma-separated)</Label>
              <Input
                id="wiz-streams"
                value={streamNamesInput}
                onChange={(e) => setStreamNamesInput(e.target.value)}
                className="h-10"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="wiz-cap">Capacity</Label>
              <Input
                id="wiz-cap"
                type="number"
                min={1}
                max={200}
                value={capacity}
                onChange={(e) => setCapacity(e.target.value)}
                className="h-10"
              />
            </div>
          </div>

          <div className="flex justify-between gap-2 pt-2">
            <Button variant="outline" onClick={() => setStep(2)} disabled={busy}>
              Back
            </Button>
            <Button onClick={() => void submitStep3()} disabled={busy} className="font-semibold">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Layers className="size-4" />}
              Create Streams &amp; Finish
            </Button>
          </div>
        </div>
      )}
    </>
  );
}
