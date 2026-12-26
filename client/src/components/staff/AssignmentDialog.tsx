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
import { Label } from '@/components/ui/label';
import { ErrorAlert, FieldError, SimpleSelect } from '@/components/academics/shared';
import { getErrorMessage, staffApi } from '@/lib/api';
import {
  CURRICULUM_LEVEL_LABELS,
  ROLE_LABELS,
  type Grade,
  type LearningArea,
  type StaffMember,
  type Stream,
} from '@/types';

export function AssignmentDialog({
  open,
  onOpenChange,
  academicYear,
  grades,
  streams,
  learningAreas,
  teachers,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  academicYear: { _id: string; name: string };
  grades: Grade[];
  streams: Stream[];
  learningAreas: LearningArea[];
  teachers: StaffMember[];
  onSaved: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        {open && (
          <AssignmentForm
            academicYear={academicYear}
            grades={grades}
            streams={streams}
            learningAreas={learningAreas}
            teachers={teachers}
            onClose={() => onOpenChange(false)}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AssignmentForm({
  academicYear,
  grades,
  streams,
  learningAreas,
  teachers,
  onClose,
  onSaved,
}: {
  academicYear: { _id: string; name: string };
  grades: Grade[];
  streams: Stream[];
  learningAreas: LearningArea[];
  teachers: StaffMember[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [gradeId, setGradeId] = useState('');
  const [streamId, setStreamId] = useState('');
  const [learningAreaId, setLearningAreaId] = useState('');
  const [teacherId, setTeacherId] = useState('');
  const [errors, setErrors] = useState<{
    gradeId?: string;
    streamId?: string;
    learningAreaId?: string;
    teacherId?: string;
  }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const selectedGrade = grades.find((g) => g._id === gradeId) ?? null;
  const filteredStreams = gradeId ? streams.filter((s) => s.gradeId === gradeId) : [];
  const filteredLearningAreas = selectedGrade
    ? learningAreas.filter((la) => la.level === selectedGrade.level)
    : [];

  function handleGradeChange(nextGradeId: string) {
    setGradeId(nextGradeId);
    setStreamId('');
    setLearningAreaId('');
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);

    const next: typeof errors = {};
    if (!gradeId) next.gradeId = 'Select a grade';
    if (!streamId) next.streamId = 'Select a stream';
    if (!learningAreaId) next.learningAreaId = 'Select a learning area';
    if (!teacherId) next.teacherId = 'Select a teacher';
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    try {
      await staffApi.createAssignment({
        academicYearId: academicYear._id,
        gradeId,
        streamId,
        learningAreaId,
        teacherId,
      });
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
        <DialogTitle className="text-lg">Assign teacher</DialogTitle>
        <DialogDescription>
          Map a teacher to a stream and CBE learning area for {academicYear.name}.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <ErrorAlert message={serverError} />

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="assign-grade">Grade</Label>
            <SimpleSelect
              id="assign-grade"
              value={gradeId}
              onValueChange={handleGradeChange}
              placeholder="Select grade"
              options={grades.map((g) => ({
                value: g._id,
                label: `${g.name} (${CURRICULUM_LEVEL_LABELS[g.level]})`,
              }))}
            />
            <FieldError message={errors.gradeId} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="assign-stream">Stream</Label>
            <SimpleSelect
              id="assign-stream"
              value={streamId}
              onValueChange={setStreamId}
              disabled={!gradeId}
              placeholder={gradeId ? 'Select stream' : 'Choose grade first'}
              options={filteredStreams.map((s) => ({ value: s._id, label: s.name }))}
            />
            <FieldError message={errors.streamId} />
            {gradeId && filteredStreams.length === 0 && (
              <p className="text-xs text-amber-600">No streams configured for this grade yet.</p>
            )}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="assign-la">Learning Area</Label>
          <SimpleSelect
            id="assign-la"
            value={learningAreaId}
            onValueChange={setLearningAreaId}
            disabled={!gradeId}
            placeholder={gradeId ? 'Select learning area' : 'Choose grade first'}
            options={filteredLearningAreas.map((la) => ({
              value: la._id,
              label: `${la.name} (${la.code})`,
            }))}
          />
          <FieldError message={errors.learningAreaId} />
          {selectedGrade && filteredLearningAreas.length === 0 && (
            <p className="text-xs text-amber-600">
              No learning areas for {CURRICULUM_LEVEL_LABELS[selectedGrade.level]} yet.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="assign-teacher">Teacher</Label>
          <SimpleSelect
            id="assign-teacher"
            value={teacherId}
            onValueChange={setTeacherId}
            placeholder="Select teacher"
            options={teachers.map((t) => ({
              value: t._id,
              label: `${t.firstName} ${t.lastName} (${ROLE_LABELS[t.role]})`,
            }))}
          />
          <FieldError message={errors.teacherId} />
          {teachers.length === 0 && (
            <p className="text-xs text-amber-600">
              No active Class or Subject Teachers found. Add one in the Staff Directory first.
            </p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            {saving ? 'Assigning…' : 'Assign teacher'}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
