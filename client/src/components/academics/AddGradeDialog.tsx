'use client';

import { useState } from 'react';
import { Loader2, Plus } from 'lucide-react';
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
import { academicsApi, getErrorMessage } from '@/lib/api';
import { CURRICULUM_LEVEL_LABELS, type CurriculumLevel } from '@/types';
import { ErrorAlert, FieldError, SimpleSelect } from './shared';

export function AddGradeDialog({
  open,
  onOpenChange,
  availableGrades,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  availableGrades: { name: string; order: number; level: CurriculumLevel }[];
  onCreated: (name: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open && (
          <AddGradeForm
            availableGrades={availableGrades}
            onClose={() => onOpenChange(false)}
            onCreated={onCreated}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AddGradeForm({
  availableGrades,
  onClose,
  onCreated,
}: {
  availableGrades: { name: string; order: number; level: CurriculumLevel }[];
  onClose: () => void;
  onCreated: (name: string) => void;
}) {
  const [name, setName] = useState(availableGrades[0]?.name ?? '');
  const [error, setError] = useState<string | null>(null);
  const [fieldErr, setFieldErr] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!name) {
      setFieldErr('Select a grade');
      return;
    }
    setFieldErr(undefined);
    setSaving(true);
    try {
      await academicsApi.createGrade(name);
      onCreated(name);
      onClose();
    } catch (err) {
      setError(getErrorMessage(err));
      setSaving(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-lg">
          <Plus className="size-5 text-primary" /> Add Grade
        </DialogTitle>
        <DialogDescription>
          Add an individual CBE grade for schools phasing in levels (e.g., Grade 7 or Grade 8) one year at a time.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={onSubmit} className="space-y-4">
        <ErrorAlert message={error} />
        <div className="space-y-1.5">
          <Label htmlFor="add-grade-select">Grade</Label>
          <SimpleSelect
            id="add-grade-select"
            value={name}
            onValueChange={setName}
            placeholder="Select grade"
            options={availableGrades.map((g) => ({
              value: g.name,
              label: `${g.name} (${CURRICULUM_LEVEL_LABELS[g.level]})`,
            }))}
          />
          <FieldError message={fieldErr} />
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || availableGrades.length === 0} className="font-semibold">
            {saving && <Loader2 className="size-4 animate-spin" />}
            Add Grade
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
