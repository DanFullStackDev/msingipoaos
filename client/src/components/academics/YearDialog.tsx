'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { academicsApi, getErrorMessage } from '@/lib/api';
import { toInputDate } from '@/lib/format';
import { TERM_NAMES, type AcademicYear, type TermName } from '@/types';
import { ErrorAlert, FieldError } from './shared';

interface TermDraft {
  name: TermName;
  startDate: string;
  endDate: string;
}

function defaultTerms(year: number): TermDraft[] {
  // Typical Kenyan school calendar; every date is editable.
  return [
    { name: 'Term 1', startDate: `${year}-01-06`, endDate: `${year}-04-04` },
    { name: 'Term 2', startDate: `${year}-04-28`, endDate: `${year}-08-01` },
    { name: 'Term 3', startDate: `${year}-08-25`, endDate: `${year}-10-31` },
  ];
}

export function YearDialog({
  open,
  onOpenChange,
  year,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  year: AcademicYear | null;
  onSaved: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        {open && <YearForm year={year} onClose={() => onOpenChange(false)} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  );
}

function YearForm({
  year,
  onClose,
  onSaved,
}: {
  year: AcademicYear | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(() => year?.name ?? String(new Date().getFullYear()));
  const [terms, setTerms] = useState<TermDraft[]>(() =>
    year
      ? TERM_NAMES.map((n) => {
          const t = year.terms.find((x) => x.name === n)!;
          return { name: n, startDate: toInputDate(t.startDate), endDate: toInputDate(t.endDate) };
        })
      : defaultTerms(new Date().getFullYear()),
  );
  const [errors, setErrors] = useState<{ name?: string; terms: (string | undefined)[] }>({ terms: [] });
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const setTerm = (i: number, patch: Partial<TermDraft>) =>
    setTerms((prev) => prev.map((t, idx) => (idx === i ? { ...t, ...patch } : t)));

  function validate() {
    const next: { name?: string; terms: (string | undefined)[] } = { terms: [] };
    if (!name.trim()) next.name = 'Year name is required';
    terms.forEach((t, i) => {
      if (!t.startDate || !t.endDate) next.terms[i] = 'Both dates are required';
      else if (t.endDate <= t.startDate) next.terms[i] = 'End date must be after the start date';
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
      const payload = { name: name.trim(), terms };
      if (year) await academicsApi.updateYear(year._id, payload);
      else await academicsApi.createYear(payload);
      onSaved();
      onClose();
    } catch (err) {
      setServerError(getErrorMessage(err));
      setSaving(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="text-lg">{year ? `Edit ${year.name}` : 'New academic year'}</DialogTitle>
        <DialogDescription>Set the name and the start/end dates of each term.</DialogDescription>
      </DialogHeader>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <ErrorAlert message={serverError} />

        <div className="space-y-1.5">
          <Label htmlFor="year-name">Year name</Label>
          <Input id="year-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="2026" className="h-10" />
          <FieldError message={errors.name} />
        </div>

        {terms.map((t, i) => (
          <fieldset key={t.name} className="space-y-2 rounded-lg border border-slate-200 p-3">
            <legend className="px-1 text-sm font-semibold text-slate-800">{t.name}</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor={`start-${i}`}>Start date</Label>
                <Input id={`start-${i}`} type="date" value={t.startDate} onChange={(e) => setTerm(i, { startDate: e.target.value })} className="h-10" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`end-${i}`}>End date</Label>
                <Input id={`end-${i}`} type="date" value={t.endDate} onChange={(e) => setTerm(i, { endDate: e.target.value })} className="h-10" />
              </div>
            </div>
            <FieldError message={errors.terms[i]} />
          </fieldset>
        ))}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            {saving ? 'Saving…' : year ? 'Save changes' : 'Create year'}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
