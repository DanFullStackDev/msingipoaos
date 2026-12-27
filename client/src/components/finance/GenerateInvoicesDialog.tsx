'use client';

import { useState } from 'react';
import { FileSpreadsheet, Loader2 } from 'lucide-react';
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
import { ErrorAlert, FieldError, SimpleSelect } from '@/components/academics/shared';
import { financeApi, getErrorMessage } from '@/lib/api';
import {
  CURRICULUM_LEVELS,
  CURRICULUM_LEVEL_LABELS,
  TERM_NAMES,
  type AcademicYear,
  type CurriculumLevel,
  type GenerateInvoicesResult,
  type Grade,
  type TermName,
} from '@/types';

export function GenerateInvoicesDialog({
  open,
  onOpenChange,
  years,
  grades,
  defaultYearId,
  defaultTerm,
  onGenerated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  years: AcademicYear[];
  grades: Grade[];
  defaultYearId?: string;
  defaultTerm?: TermName;
  onGenerated: (result: GenerateInvoicesResult, message: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        {open && (
          <GenerateInvoicesForm
            years={years}
            grades={grades}
            defaultYearId={defaultYearId}
            defaultTerm={defaultTerm}
            onClose={() => onOpenChange(false)}
            onGenerated={onGenerated}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function GenerateInvoicesForm({
  years,
  grades,
  defaultYearId,
  defaultTerm,
  onClose,
  onGenerated,
}: {
  years: AcademicYear[];
  grades: Grade[];
  defaultYearId?: string;
  defaultTerm?: TermName;
  onClose: () => void;
  onGenerated: (result: GenerateInvoicesResult, message: string) => void;
}) {
  const [academicYearId, setAcademicYearId] = useState(
    defaultYearId ?? years.find((y) => y.isCurrent)?._id ?? years[0]?._id ?? '',
  );
  const [termName, setTermName] = useState<string>(defaultTerm ?? 'Term 1');
  const [scope, setScope] = useState<'LEVEL' | 'GRADE'>('LEVEL');
  const [level, setLevel] = useState<string>('LOWER_PRIMARY');
  const [gradeId, setGradeId] = useState<string>(grades[0]?._id ?? '');
  const [dueDate, setDueDate] = useState('');
  const [includeOptional, setIncludeOptional] = useState(false);
  const [errors, setErrors] = useState<{ academicYearId?: string; scope?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);

    const next: typeof errors = {};
    if (!academicYearId) next.academicYearId = 'Select an academic year';
    if (scope === 'LEVEL' && !level) next.scope = 'Select a CBE level';
    if (scope === 'GRADE' && !gradeId) next.scope = 'Select a grade';
    setErrors(next);
    if (Object.keys(next).length) return;

    setSubmitting(true);
    try {
      const res = await financeApi.generateInvoices({
        academicYearId,
        termName: termName as TermName,
        ...(scope === 'LEVEL' ? { level: level as CurriculumLevel } : { gradeId }),
        includeOptionalItems: includeOptional,
        dueDate: dueDate || undefined,
      });
      onGenerated(res.data, res.message);
      onClose();
    } catch (err) {
      setServerError(getErrorMessage(err));
      setSubmitting(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-lg">
          <FileSpreadsheet className="size-5 text-primary" /> Bulk Generate Term Invoices
        </DialogTitle>
        <DialogDescription>
          Generates invoices for all ACTIVE learners in the selected level or grade. Already-invoiced learners are skipped automatically.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <ErrorAlert message={serverError} />

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="gen-year">Academic Year</Label>
            <SimpleSelect
              id="gen-year"
              value={academicYearId}
              onValueChange={setAcademicYearId}
              placeholder="Select year"
              options={years.map((y) => ({ value: y._id, label: y.isCurrent ? `${y.name} (Active)` : y.name }))}
            />
            <FieldError message={errors.academicYearId} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="gen-term">Term</Label>
            <SimpleSelect
              id="gen-term"
              value={termName}
              onValueChange={setTermName}
              options={TERM_NAMES.map((t) => ({ value: t, label: t }))}
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label>Invoice scope</Label>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setScope('LEVEL')}
              className={`h-10 rounded-lg border text-sm font-medium transition-colors ${
                scope === 'LEVEL'
                  ? 'border-[#0F172A] bg-[#0F172A] text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              By CBE Level
            </button>
            <button
              type="button"
              onClick={() => setScope('GRADE')}
              className={`h-10 rounded-lg border text-sm font-medium transition-colors ${
                scope === 'GRADE'
                  ? 'border-[#0F172A] bg-[#0F172A] text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              Single Grade
            </button>
          </div>
        </div>

        {scope === 'LEVEL' ? (
          <div className="space-y-1.5">
            <Label htmlFor="gen-level">CBE Level</Label>
            <SimpleSelect
              id="gen-level"
              value={level}
              onValueChange={setLevel}
              options={CURRICULUM_LEVELS.map((l) => ({ value: l, label: CURRICULUM_LEVEL_LABELS[l] }))}
            />
            <FieldError message={errors.scope} />
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label htmlFor="gen-grade">Grade</Label>
            <SimpleSelect
              id="gen-grade"
              value={gradeId}
              onValueChange={setGradeId}
              placeholder="Select grade"
              options={grades.map((g) => ({ value: g._id, label: g.name }))}
            />
            <FieldError message={errors.scope} />
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="gen-due">Due date (optional)</Label>
          <Input
            id="gen-due"
            type="date"
            value={dueDate}
            onChange={(e) => setDueDate(e.target.value)}
            className="h-10"
          />
        </div>

        <label
          className={`flex h-11 cursor-pointer items-center gap-2.5 rounded-lg border px-3 text-sm transition-colors ${
            includeOptional ? 'border-primary bg-emerald-50 text-emerald-900' : 'border-slate-200 hover:bg-slate-50'
          }`}
        >
          <input
            type="checkbox"
            className="size-4 accent-emerald-500"
            checked={includeOptional}
            onChange={(e) => setIncludeOptional(e.target.checked)}
          />
          <span>Include optional items (e.g. Lunch, Transport)</span>
        </label>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting && <Loader2 className="size-4 animate-spin" />}
            {submitting ? 'Generating…' : 'Generate Invoices'}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
