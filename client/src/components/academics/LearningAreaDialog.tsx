'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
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
import { useAuthStore } from '@/store/authStore';
import {
  CURRICULUM_LEVELS,
  CURRICULUM_LEVEL_LABELS,
  SCHOOL_LEVEL_TO_CURRICULUM_LEVELS,
  type CurriculumLevel,
  type LearningArea,
} from '@/types';
import { ErrorAlert, FieldError, SimpleSelect } from './shared';

const CODE_REGEX = /^[A-Z0-9-]{2,12}$/;

export function LearningAreaDialog({
  open,
  onOpenChange,
  learningArea,
  defaultLevel,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  learningArea: LearningArea | null;
  defaultLevel?: CurriculumLevel;
  onSaved: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        {open && (
          <LearningAreaForm
            learningArea={learningArea}
            defaultLevel={defaultLevel}
            onClose={() => onOpenChange(false)}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function LearningAreaForm({
  learningArea,
  defaultLevel,
  onClose,
  onSaved,
}: {
  learningArea: LearningArea | null;
  defaultLevel?: CurriculumLevel;
  onClose: () => void;
  onSaved: () => void;
}) {
  const levelsOffered = useAuthStore((s) => s.school?.levelsOffered);
  const offeredLevels: CurriculumLevel[] = levelsOffered?.length
    ? CURRICULUM_LEVELS.filter((lvl) =>
        levelsOffered.flatMap((sl) => SCHOOL_LEVEL_TO_CURRICULUM_LEVELS[sl]).includes(lvl),
      )
    : CURRICULUM_LEVELS;

  const [level, setLevel] = useState<string>(
    learningArea?.level ??
      (defaultLevel && offeredLevels.includes(defaultLevel) ? defaultLevel : offeredLevels[0] ?? 'LOWER_PRIMARY'),
  );
  const [name, setName] = useState(learningArea?.name ?? '');
  const [code, setCode] = useState(learningArea?.code ?? '');
  const [isCore, setIsCore] = useState(learningArea?.isCore ?? true);
  const [errors, setErrors] = useState<{ level?: string; name?: string; code?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);

    const next: typeof errors = {};
    const trimmedName = name.trim();
    const trimmedCode = code.trim().toUpperCase();

    if (!learningArea && !level) next.level = 'Select a CBE level';
    if (!trimmedName) next.name = 'Learning area name is required';
    if (!trimmedCode) next.code = 'Code is required';
    else if (!CODE_REGEX.test(trimmedCode)) {
      next.code = 'Code must be 2–12 characters (letters, numbers or -)';
    }

    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    try {
      if (learningArea) {
        await academicsApi.updateLearningArea(learningArea._id, {
          name: trimmedName,
          code: trimmedCode,
          isCore,
        });
      } else {
        await academicsApi.createLearningArea({
          name: trimmedName,
          code: trimmedCode,
          level: level as CurriculumLevel,
          isCore,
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
          {learningArea ? 'Edit learning area' : 'Add learning area'}
        </DialogTitle>
        <DialogDescription>
          {learningArea
            ? 'Update the name, code, or core classification for this learning area.'
            : 'Create a CBE learning area for a curriculum level.'}
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <ErrorAlert message={serverError} />

        <div className="space-y-1.5">
          <Label htmlFor="la-level">CBE level</Label>
          <SimpleSelect
            id="la-level"
            value={level}
            onValueChange={setLevel}
            disabled={!!learningArea}
            placeholder="Select a level"
            options={(learningArea ? CURRICULUM_LEVELS : offeredLevels).map((l) => ({
              value: l,
              label: CURRICULUM_LEVEL_LABELS[l],
            }))}
          />
          <FieldError message={errors.level} />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="la-name">Name</Label>
            <Input
              id="la-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Integrated Science"
              className="h-10"
            />
            <FieldError message={errors.name} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="la-code">Code</Label>
            <Input
              id="la-code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="e.g. INT-SCI"
              className="h-10 font-mono uppercase"
            />
            <FieldError message={errors.code} />
          </div>
        </div>

        <label
          className={`flex h-11 cursor-pointer items-center gap-2.5 rounded-lg border px-3 text-sm transition-colors ${
            isCore ? 'border-primary bg-emerald-50 text-emerald-900' : 'border-slate-200 hover:bg-slate-50'
          }`}
        >
          <input
            type="checkbox"
            className="size-4 accent-emerald-500"
            checked={isCore}
            onChange={(e) => setIsCore(e.target.checked)}
          />
          <span className="font-medium">Core learning area</span>
          <span className="ml-auto text-xs text-slate-500">{isCore ? 'Required' : 'Optional'}</span>
        </label>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            {saving ? 'Saving…' : learningArea ? 'Save changes' : 'Add learning area'}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
