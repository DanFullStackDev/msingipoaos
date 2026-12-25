'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { academicsApi, getErrorMessage } from '@/lib/api';
import type { Grade, Stream, TeacherOption } from '@/types';
import { ErrorAlert, FieldError, SimpleSelect } from './shared';

const NONE = 'none';

export function StreamDialog({
  open,
  onOpenChange,
  grades,
  teachers,
  stream,
  defaultGradeId,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  grades: Grade[];
  teachers: TeacherOption[];
  /** Provide to edit; omit/null to create. */
  stream: Stream | null;
  defaultGradeId?: string;
  onSaved: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto">
        {open && (
          <StreamForm
            grades={grades}
            teachers={teachers}
            stream={stream}
            defaultGradeId={defaultGradeId}
            onClose={() => onOpenChange(false)}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function StreamForm({
  grades,
  teachers,
  stream,
  defaultGradeId,
  onClose,
  onSaved,
}: {
  grades: Grade[];
  teachers: TeacherOption[];
  stream: Stream | null;
  defaultGradeId?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [gradeId, setGradeId] = useState(stream?.gradeId ?? defaultGradeId ?? '');
  const [name, setName] = useState(stream?.name ?? '');
  const [capacity, setCapacity] = useState(String(stream?.capacity ?? 40));
  const [teacherId, setTeacherId] = useState(stream?.classTeacher?._id ?? NONE);
  const [errors, setErrors] = useState<{ gradeId?: string; name?: string; capacity?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const gradeName = grades.find((g) => g._id === gradeId)?.name;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);

    const next: typeof errors = {};
    if (!gradeId) next.gradeId = 'Select a grade';
    if (!name.trim()) next.name = 'Stream name is required';
    const cap = Number(capacity);
    if (!Number.isInteger(cap) || cap < 1 || cap > 200) next.capacity = 'Enter a whole number from 1 to 200';
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    try {
      const classTeacherId = teacherId === NONE ? null : teacherId;
      if (stream) await academicsApi.updateStream(stream._id, { name: name.trim(), capacity: cap, classTeacherId });
      else await academicsApi.createStream({ gradeId, name: name.trim(), capacity: cap, classTeacherId });
      onSaved();
      onClose();
    } catch (err) {
      setServerError(getErrorMessage(err));
      setSaving(false);
    }
  }

  const teacherOptions = [
    { value: NONE, label: 'Unassigned' },
    ...teachers.map((t) => ({ value: t._id, label: `${t.firstName} ${t.lastName}` })),
  ];

  return (
    <>
      <DialogHeader>
        <DialogTitle className="text-lg">{stream ? 'Edit stream' : 'Add a stream'}</DialogTitle>
        <DialogDescription>
          {gradeName && name.trim() ? `Preview: ${gradeName} ${name.trim()}` : 'e.g. Grade 7 North, Grade 4 Blue, PP1 A'}
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <ErrorAlert message={serverError} />

        <div className="space-y-1.5">
          <Label htmlFor="stream-grade">Grade</Label>
          <SimpleSelect
            id="stream-grade"
            value={gradeId}
            onValueChange={setGradeId}
            disabled={!!stream}
            placeholder="Select a grade"
            options={grades.map((g) => ({ value: g._id, label: g.name }))}
          />
          <FieldError message={errors.gradeId} />
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="stream-name">Stream name</Label>
            <Input id="stream-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="North" className="h-10" />
            <FieldError message={errors.name} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="stream-capacity">Capacity</Label>
            <Input id="stream-capacity" type="number" inputMode="numeric" min={1} max={200} value={capacity} onChange={(e) => setCapacity(e.target.value)} className="h-10" />
            <FieldError message={errors.capacity} />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="stream-teacher">Class teacher</Label>
          <SimpleSelect id="stream-teacher" value={teacherId} onValueChange={setTeacherId} options={teacherOptions} />
          {teachers.length === 0 && (
            <p className="text-xs text-slate-500">
              No teacher accounts exist at this school yet. You can assign a class teacher later.
            </p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            {saving ? 'Saving…' : stream ? 'Save changes' : 'Add stream'}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
