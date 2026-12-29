'use client';

import { useState } from 'react';
import { Layers, Loader2 } from 'lucide-react';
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
import type { Grade } from '@/types';
import { ErrorAlert, FieldError } from './shared';

const PRESETS = [
  { label: 'Single class (Main)', names: 'Main' },
  { label: '2 Streams (North, South)', names: 'North, South' },
  { label: '3 Streams (East, West, North)', names: 'East, West, North' },
  { label: 'Letters (A, B)', names: 'A, B' },
];

export function BulkStreamsDialog({
  open,
  onOpenChange,
  grades,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  grades: Grade[];
  onCreated: (message: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        {open && (
          <BulkStreamsForm
            grades={grades}
            onClose={() => onOpenChange(false)}
            onCreated={onCreated}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function BulkStreamsForm({
  grades,
  onClose,
  onCreated,
}: {
  grades: Grade[];
  onClose: () => void;
  onCreated: (message: string) => void;
}) {
  const [namesInput, setNamesInput] = useState('North, South');
  const [capacity, setCapacity] = useState('40');
  const [allGrades, setAllGrades] = useState(true);
  const [selectedGradeIds, setSelectedGradeIds] = useState<string[]>(() => grades.map((g) => g._id));
  const [errors, setErrors] = useState<{ names?: string; capacity?: string; grades?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const parsedNames = namesInput
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  function toggleGrade(id: string) {
    setSelectedGradeIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);

    const next: typeof errors = {};
    if (parsedNames.length === 0) next.names = 'Enter at least one stream name';
    const cap = Number(capacity);
    if (!Number.isInteger(cap) || cap < 1 || cap > 200) next.capacity = 'Whole number 1–200';
    if (!allGrades && selectedGradeIds.length === 0) next.grades = 'Select at least one grade';

    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    try {
      const res = await academicsApi.bulkCreateStreams({
        gradeIds: allGrades ? undefined : selectedGradeIds,
        streamNames: parsedNames,
        capacity: cap,
      });
      onCreated(res.message);
      onClose();
    } catch (err) {
      setServerError(getErrorMessage(err));
      setSaving(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-lg">
          <Layers className="size-5 text-primary" /> Bulk Create Streams
        </DialogTitle>
        <DialogDescription>
          Create matching streams across multiple grades in one click. Existing streams are safely skipped.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <ErrorAlert message={serverError} />

        <div className="space-y-2">
          <Label>Quick presets</Label>
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => (
              <button
                key={p.names}
                type="button"
                onClick={() => setNamesInput(p.names)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                  namesInput.trim() === p.names
                    ? 'border-[#0F172A] bg-[#0F172A] text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="bulk-stream-names">Stream names (comma-separated)</Label>
            <Input
              id="bulk-stream-names"
              value={namesInput}
              onChange={(e) => setNamesInput(e.target.value)}
              placeholder="North, South"
              className="h-10"
            />
            <FieldError message={errors.names} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="bulk-stream-cap">Capacity</Label>
            <Input
              id="bulk-stream-cap"
              type="number"
              min={1}
              max={200}
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
              className="h-10"
            />
            <FieldError message={errors.capacity} />
          </div>
        </div>

        <div className="space-y-2">
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-800">
            <input
              type="checkbox"
              className="size-4 accent-emerald-500"
              checked={allGrades}
              onChange={(e) => setAllGrades(e.target.checked)}
            />
            Apply to all {grades.length} grades
          </label>

          {!allGrades && (
            <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-slate-200 bg-slate-50 p-2.5 sm:grid-cols-3">
              {grades.map((g) => (
                <label
                  key={g._id}
                  className="flex cursor-pointer items-center gap-1.5 rounded px-1.5 py-1 text-xs hover:bg-white"
                >
                  <input
                    type="checkbox"
                    className="size-3.5 accent-emerald-500"
                    checked={selectedGradeIds.includes(g._id)}
                    onChange={() => toggleGrade(g._id)}
                  />
                  <span>{g.name}</span>
                </label>
              ))}
            </div>
          )}
          <FieldError message={errors.grades} />
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving} className="font-semibold">
            {saving && <Loader2 className="size-4 animate-spin" />}
            Create Streams
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
