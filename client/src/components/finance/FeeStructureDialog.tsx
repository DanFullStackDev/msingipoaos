'use client';

import { useState } from 'react';
import { AlertTriangle, Loader2, Plus, Trash2 } from 'lucide-react';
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
import { formatKes } from '@/lib/format';
import { useAuthStore } from '@/store/authStore';
import {
  CURRICULUM_LEVELS,
  CURRICULUM_LEVEL_LABELS,
  FEE_BOARDING_LABELS,
  FEE_BOARDING_SCOPES,
  SCHOOL_LEVEL_TO_CURRICULUM_LEVELS,
  TERM_NAMES,
  type AcademicYear,
  type CurriculumLevel,
  type FeeBoardingScope,
  type FeeStructure,
  type Grade,
  type TermName,
} from '@/types';

const NONE = 'none';

interface ItemDraft {
  id: number;
  name: string;
  amount: string;
  isOptional: boolean;
}

export function FeeStructureDialog({
  open,
  onOpenChange,
  feeStructure,
  years,
  grades,
  defaultYearId,
  defaultTerm,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  feeStructure: FeeStructure | null;
  years: AcademicYear[];
  grades: Grade[];
  defaultYearId?: string;
  defaultTerm?: TermName;
  onSaved: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        {open && (
          <FeeStructureForm
            feeStructure={feeStructure}
            years={years}
            grades={grades}
            defaultYearId={defaultYearId}
            defaultTerm={defaultTerm}
            onClose={() => onOpenChange(false)}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function FeeStructureForm({
  feeStructure,
  years,
  grades,
  defaultYearId,
  defaultTerm,
  onClose,
  onSaved,
}: {
  feeStructure: FeeStructure | null;
  years: AcademicYear[];
  grades: Grade[];
  defaultYearId?: string;
  defaultTerm?: TermName;
  onClose: () => void;
  onSaved: () => void;
}) {
  const levelsOffered = useAuthStore((s) => s.school?.levelsOffered);
  const allowedLevels: CurriculumLevel[] = levelsOffered?.length
    ? levelsOffered.flatMap((l) => SCHOOL_LEVEL_TO_CURRICULUM_LEVELS[l])
    : CURRICULUM_LEVELS;

  const [academicYearId, setAcademicYearId] = useState(
    feeStructure?.academicYearId?._id ?? defaultYearId ?? years.find((y) => y.isCurrent)?._id ?? years[0]?._id ?? '',
  );
  const [termName, setTermName] = useState<string>(feeStructure?.termName ?? defaultTerm ?? 'Term 1');
  const [level, setLevel] = useState<string>(feeStructure?.level ?? allowedLevels[0] ?? 'LOWER_PRIMARY');
  const [gradeId, setGradeId] = useState<string>(feeStructure?.gradeId?._id ?? NONE);
  const [boardingStatus, setBoardingStatus] = useState<string>(feeStructure?.boardingStatus ?? 'ALL');

  const [nextItemId, setNextItemId] = useState(() => (feeStructure?.items.length ?? 2) + 1);
  const [items, setItems] = useState<ItemDraft[]>(() =>
    feeStructure
      ? feeStructure.items.map((it, idx) => ({
          id: idx + 1,
          name: it.name,
          amount: String(it.amount),
          isOptional: it.isOptional,
        }))
      : [
          { id: 1, name: 'Tuition', amount: '', isOptional: false },
          { id: 2, name: 'Lunch Program', amount: '', isOptional: true },
        ],
  );

  const [errors, setErrors] = useState<{ academicYearId?: string; items?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const levelGrades = grades.filter((g) => g.level === level);
  const totalMandatory = items.reduce((sum, it) => {
    if (it.isOptional) return sum;
    const n = Number(it.amount);
    return Number.isFinite(n) && n > 0 ? sum + n : sum;
  }, 0);

  function handleLevelChange(nextLevel: string) {
    setLevel(nextLevel);
    setGradeId(NONE);
  }

  function addItem() {
    setItems((prev) => [...prev, { id: nextItemId, name: '', amount: '', isOptional: false }]);
    setNextItemId((n) => n + 1);
  }

  function updateItem(id: number, patch: Partial<ItemDraft>) {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }

  function removeItem(id: number) {
    setItems((prev) => (prev.length <= 1 ? prev : prev.filter((it) => it.id !== id)));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);

    const nextErr: typeof errors = {};
    if (!feeStructure && !academicYearId) nextErr.academicYearId = 'Select an academic year';

    const cleanItems = items.map((it) => ({
      name: it.name.trim(),
      amount: Number(it.amount),
      isOptional: it.isOptional,
    }));

    if (cleanItems.length === 0) {
      nextErr.items = 'Add at least one fee item';
    } else if (cleanItems.some((it) => !it.name)) {
      nextErr.items = 'Every fee item needs a name';
    } else if (cleanItems.some((it) => !Number.isFinite(it.amount) || it.amount < 0)) {
      nextErr.items = 'Every fee item must have a valid non-negative KES amount';
    }

    setErrors(nextErr);
    if (Object.keys(nextErr).length) return;

    setSaving(true);
    try {
      if (feeStructure) {
        await financeApi.updateFeeStructure(feeStructure._id, {
          gradeId: gradeId === NONE ? null : gradeId,
          boardingStatus: boardingStatus as FeeBoardingScope,
          items: cleanItems,
        });
      } else {
        await financeApi.createFeeStructure({
          academicYearId,
          termName: termName as TermName,
          level: level as CurriculumLevel,
          gradeId: gradeId === NONE ? null : gradeId,
          boardingStatus: boardingStatus as FeeBoardingScope,
          items: cleanItems,
        });
      }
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
        <DialogTitle className="text-lg">
          {feeStructure ? 'Edit fee structure' : 'New fee structure'}
        </DialogTitle>
        <DialogDescription>
          Define itemized term fees in KES. Mark levies like Lunch or Transport as optional if not billed to everyone.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <ErrorAlert message={serverError} />

        {feeStructure && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-600" />
            <span>
              Changes apply only to future generated invoices; existing invoices keep their original amounts.
            </span>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="fs-year">Academic Year</Label>
            <SimpleSelect
              id="fs-year"
              value={academicYearId}
              onValueChange={setAcademicYearId}
              disabled={!!feeStructure}
              placeholder="Select year"
              options={years.map((y) => ({ value: y._id, label: y.isCurrent ? `${y.name} (Active)` : y.name }))}
            />
            <FieldError message={errors.academicYearId} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="fs-term">Term</Label>
            <SimpleSelect
              id="fs-term"
              value={termName}
              onValueChange={setTermName}
              disabled={!!feeStructure}
              options={TERM_NAMES.map((t) => ({ value: t, label: t }))}
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="fs-level">CBE Level</Label>
            <SimpleSelect
              id="fs-level"
              value={level}
              onValueChange={handleLevelChange}
              disabled={!!feeStructure}
              options={allowedLevels.map((l) => ({ value: l, label: CURRICULUM_LEVEL_LABELS[l] }))}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="fs-grade">Grade override</Label>
            <SimpleSelect
              id="fs-grade"
              value={gradeId}
              onValueChange={setGradeId}
              options={[
                { value: NONE, label: 'All grades in level' },
                ...levelGrades.map((g) => ({ value: g._id, label: `${g.name} only` })),
              ]}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="fs-boarding">Boarding scope</Label>
            <SimpleSelect
              id="fs-boarding"
              value={boardingStatus}
              onValueChange={setBoardingStatus}
              options={FEE_BOARDING_SCOPES.map((b) => ({ value: b, label: FEE_BOARDING_LABELS[b] }))}
            />
          </div>
        </div>

        <div className="space-y-2.5 rounded-lg border border-slate-200 p-3.5">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-semibold tracking-wide text-slate-600 uppercase">
              Fee line items (KES)
            </Label>
            <Button type="button" variant="outline" size="sm" className="h-8" onClick={addItem}>
              <Plus className="size-3.5" /> Add item
            </Button>
          </div>

          <div className="space-y-2">
            {items.map((item) => (
              <div key={item.id} className="grid grid-cols-1 gap-2 rounded-md border border-slate-100 bg-slate-50/70 p-2 sm:grid-cols-[1fr_130px_auto_auto] sm:items-center">
                <Input
                  value={item.name}
                  onChange={(e) => updateItem(item.id, { name: e.target.value })}
                  placeholder="e.g. Tuition, JS Science Lab Levy"
                  className="h-9 bg-white"
                />
                <Input
                  type="number"
                  inputMode="decimal"
                  min={0}
                  value={item.amount}
                  onChange={(e) => updateItem(item.id, { amount: e.target.value })}
                  placeholder="Amount"
                  className="h-9 bg-white"
                />
                <label className="flex cursor-pointer items-center gap-1.5 px-1 text-xs text-slate-600">
                  <input
                    type="checkbox"
                    className="size-4 accent-emerald-500"
                    checked={item.isOptional}
                    onChange={(e) => updateItem(item.id, { isOptional: e.target.checked })}
                  />
                  Optional
                </label>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Remove item"
                  disabled={items.length <= 1}
                  className="text-red-600 hover:text-red-700"
                  onClick={() => removeItem(item.id)}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            ))}
          </div>

          <FieldError message={errors.items} />

          <div className="flex items-center justify-between border-t border-slate-200 pt-2.5 text-sm">
            <span className="font-medium text-slate-600">Total Mandatory Fees</span>
            <span className="text-base font-semibold text-emerald-700">{formatKes(totalMandatory)}</span>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            {saving ? 'Saving…' : feeStructure ? 'Save changes' : 'Create fee structure'}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
