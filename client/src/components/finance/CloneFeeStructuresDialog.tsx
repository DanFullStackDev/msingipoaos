'use client';

import { useState } from 'react';
import { Copy, Loader2 } from 'lucide-react';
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
import { ErrorAlert, SimpleSelect } from '@/components/academics/shared';
import { financeApi, getErrorMessage } from '@/lib/api';
import { TERM_NAMES, type AcademicYear, type TermName } from '@/types';

export function CloneFeeStructuresDialog({
  open,
  onOpenChange,
  years,
  onCloned,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  years: AcademicYear[];
  onCloned: (message: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open && (
          <CloneFeeStructuresForm
            years={years}
            onClose={() => onOpenChange(false)}
            onCloned={onCloned}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function CloneFeeStructuresForm({
  years,
  onClose,
  onCloned,
}: {
  years: AcademicYear[];
  onClose: () => void;
  onCloned: (message: string) => void;
}) {
  const activeYear = years.find((y) => y.isCurrent) ?? years[0];
  const activeTerm = activeYear?.terms.find((t) => t.isCurrent)?.name ?? 'Term 1';
  const defaultTargetTerm: TermName =
    activeTerm === 'Term 1' ? 'Term 2' : activeTerm === 'Term 2' ? 'Term 3' : 'Term 1';

  const [sourceYearId, setSourceYearId] = useState(activeYear?._id ?? '');
  const [sourceTerm, setSourceTerm] = useState<string>(activeTerm);
  const [targetYearId, setTargetYearId] = useState(activeYear?._id ?? '');
  const [targetTerm, setTargetTerm] = useState<string>(defaultTargetTerm);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!sourceYearId || !targetYearId) {
      setError('Select both source and target academic years.');
      return;
    }
    if (sourceYearId === targetYearId && sourceTerm === targetTerm) {
      setError('Target year and term must differ from the source.');
      return;
    }

    setSaving(true);
    try {
      const res = await financeApi.cloneFeeStructures({
        sourceAcademicYearId: sourceYearId,
        sourceTermName: sourceTerm as TermName,
        targetAcademicYearId: targetYearId,
        targetTermName: targetTerm as TermName,
      });
      onCloned(res.message);
      onClose();
    } catch (err) {
      setError(getErrorMessage(err));
      setSaving(false);
    }
  }

  const yearOptions = years.map((y) => ({
    value: y._id,
    label: y.isCurrent ? `${y.name} (Active)` : y.name,
  }));

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-lg">
          <Copy className="size-5 text-primary" /> Clone Fee Structures
        </DialogTitle>
        <DialogDescription>
          Copy all fee structures from one term to another in 1 click. Any matching structure that already exists in the target term is skipped safely.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={onSubmit} className="space-y-4">
        <ErrorAlert message={error} />

        <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3">
          <p className="text-xs font-semibold tracking-wide text-slate-600 uppercase">Copy From</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="cl-src-year">Source Year</Label>
              <SimpleSelect
                id="cl-src-year"
                value={sourceYearId}
                onValueChange={setSourceYearId}
                options={yearOptions}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cl-src-term">Source Term</Label>
              <SimpleSelect
                id="cl-src-term"
                value={sourceTerm}
                onValueChange={setSourceTerm}
                options={TERM_NAMES.map((t) => ({ value: t, label: t }))}
              />
            </div>
          </div>
        </div>

        <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/40 p-3">
          <p className="text-xs font-semibold tracking-wide text-emerald-800 uppercase">Copy To</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="cl-tgt-year">Target Year</Label>
              <SimpleSelect
                id="cl-tgt-year"
                value={targetYearId}
                onValueChange={setTargetYearId}
                options={yearOptions}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="cl-tgt-term">Target Term</Label>
              <SimpleSelect
                id="cl-tgt-term"
                value={targetTerm}
                onValueChange={setTargetTerm}
                options={TERM_NAMES.map((t) => ({ value: t, label: t }))}
              />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || years.length === 0} className="font-semibold">
            {saving && <Loader2 className="size-4 animate-spin" />}
            {saving ? 'Cloning…' : 'Clone Structures'}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
