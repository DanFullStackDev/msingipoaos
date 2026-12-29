'use client';

import { useMemo, useState } from 'react';
import { Loader2, PlusCircle, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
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
import { Textarea } from '@/components/ui/textarea';
import { ErrorAlert, FieldError, SimpleSelect } from '@/components/academics/shared';
import { StudentSearchPicker } from '@/components/students/StudentSearchPicker';
import { financeApi, getErrorMessage } from '@/lib/api';
import {
  CURRICULUM_LEVELS,
  CURRICULUM_LEVEL_LABELS,
  EXTRA_FEE_TARGETS,
  EXTRA_FEE_TARGET_LABELS,
  TERM_NAMES,
  type AcademicYear,
  type CurriculumLevel,
  type ExtraFeeTargetType,
  type Grade,
  type Stream,
  type Student,
  type TermName,
} from '@/types';

export function ExtraFeeDialog({
  open,
  onOpenChange,
  years,
  grades,
  streams,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  years: AcademicYear[];
  grades: Grade[];
  streams: Stream[];
  onCreated: (message: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        {open && (
          <ExtraFeeForm
            years={years}
            grades={grades}
            streams={streams}
            onClose={() => onOpenChange(false)}
            onCreated={onCreated}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ExtraFeeForm({
  years,
  grades,
  streams,
  onClose,
  onCreated,
}: {
  years: AcademicYear[];
  grades: Grade[];
  streams: Stream[];
  onClose: () => void;
  onCreated: (message: string) => void;
}) {
  const activeYear = years.find((y) => y.isCurrent) ?? years[0];
  const activeTerm = activeYear?.terms.find((t) => t.isCurrent)?.name ?? 'Term 1';

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [isOptional, setIsOptional] = useState(false);
  const [allowDuplicate, setAllowDuplicate] = useState(false);
  const [academicYearId, setAcademicYearId] = useState(activeYear?._id ?? '');
  const [termName, setTermName] = useState<string>(activeTerm);
  const [targetType, setTargetType] = useState<ExtraFeeTargetType>('SCHOOL');
  const [targetLevel, setTargetLevel] = useState<string>(CURRICULUM_LEVELS[0]);
  const [selectedGradeIds, setSelectedGradeIds] = useState<string[]>([]);
  const [selectedStreamIds, setSelectedStreamIds] = useState<string[]>([]);
  const [selectedStudents, setSelectedStudents] = useState<Student[]>([]);
  const [pickerStudent, setPickerStudent] = useState<Student | null>(null);

  const [errors, setErrors] = useState<{ title?: string; amount?: string; target?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const sortedGrades = useMemo(
    () => [...grades].sort((a, b) => a.order - b.order),
    [grades],
  );

  const gradeNameById = useMemo(
    () => new Map(grades.map((g) => [g._id, g.name])),
    [grades],
  );

  const sortedStreams = useMemo(() => {
    const orderMap = new Map(grades.map((g) => [g._id, g.order]));
    return [...streams].sort((a, b) => {
      const diff = (orderMap.get(a.gradeId) ?? 99) - (orderMap.get(b.gradeId) ?? 99);
      return diff !== 0 ? diff : a.name.localeCompare(b.name);
    });
  }, [streams, grades]);

  function toggleId(list: string[], id: string, setter: (next: string[]) => void) {
    setter(list.includes(id) ? list.filter((item) => item !== id) : [...list, id]);
  }

  function handleAddStudent(student: Student | null) {
    if (!student) return;
    setSelectedStudents((prev) =>
      prev.some((s) => s._id === student._id) ? prev : [...prev, student],
    );
    setPickerStudent(null);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);

    const next: typeof errors = {};
    if (title.trim().length < 2) {
      next.title = 'Enter a fee title (e.g. Science Trip, Remedial, School Uniform)';
    }
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) {
      next.amount = 'Enter a positive amount in KES';
    }
    if (targetType === 'GRADE' && selectedGradeIds.length === 0) {
      next.target = 'Select at least one grade';
    } else if (targetType === 'STREAM' && selectedStreamIds.length === 0) {
      next.target = 'Select at least one stream';
    } else if (targetType === 'STUDENTS' && selectedStudents.length === 0) {
      next.target = 'Search and add at least one learner';
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    setSaving(true);
    try {
      const res = await financeApi.createExtraFee({
        title: title.trim(),
        description: description.trim() || undefined,
        amount: num,
        dueDate: dueDate || undefined,
        isOptional,
        allowDuplicate,
        academicYearId: academicYearId || undefined,
        termName: termName as TermName,
        targetType,
        ...(targetType === 'LEVEL' ? { targetLevel: targetLevel as CurriculumLevel } : {}),
        ...(targetType === 'GRADE' ? { targetGradeIds: selectedGradeIds } : {}),
        ...(targetType === 'STREAM' ? { targetStreamIds: selectedStreamIds } : {}),
        ...(targetType === 'STUDENTS' ? { targetStudentIds: selectedStudents.map((s) => s._id) } : {}),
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
          <PlusCircle className="size-5 text-primary" /> Introduce Extra / Other Fee
        </DialogTitle>
        <DialogDescription>
          Bill trips, remedial lessons, uniforms, exam levies, or lost books without affecting standard term fee invoices.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <ErrorAlert message={serverError} />

        <div className="space-y-1.5">
          <Label htmlFor="ef-title">Fee Title</Label>
          <Input
            id="ef-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Term 2 Science Trip, Grade 8 Remedial, School Sweater"
            className="h-10"
          />
          <FieldError message={errors.title} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ef-desc">Description / Notes (optional)</Label>
          <Textarea
            id="ef-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Details shown to parents on their fee portal…"
            className="min-h-16 text-sm"
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="ef-amount">Amount per Learner (KES)</Label>
            <Input
              id="ef-amount"
              type="number"
              inputMode="decimal"
              min={1}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="e.g. 1500"
              className="h-10"
            />
            <FieldError message={errors.amount} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ef-due">Due Date (optional)</Label>
            <Input
              id="ef-due"
              type="date"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              className="h-10"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="ef-year">Academic Year</Label>
            <SimpleSelect
              id="ef-year"
              value={academicYearId}
              onValueChange={setAcademicYearId}
              options={years.map((y) => ({
                value: y._id,
                label: y.isCurrent ? `${y.name} (Active)` : y.name,
              }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="ef-term">Term</Label>
            <SimpleSelect
              id="ef-term"
              value={termName}
              onValueChange={setTermName}
              options={TERM_NAMES.map((t) => ({ value: t, label: t }))}
            />
          </div>
        </div>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-sm">
          <input
            type="checkbox"
            checked={isOptional}
            onChange={(e) => setIsOptional(e.target.checked)}
            className="mt-0.5 size-4 rounded border-slate-300 accent-emerald-600"
          />
          <span>
            <span className="font-medium text-slate-900">Mark as Optional Fee</span>
            <span className="block text-xs text-slate-500">
              Parents will see this separated from mandatory fee arrears (useful for optional trips, clubs, or lunch).
            </span>
          </span>
        </label>

        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-slate-200 bg-white p-3 text-sm">
          <input
            type="checkbox"
            checked={allowDuplicate}
            onChange={(e) => setAllowDuplicate(e.target.checked)}
            className="mt-0.5 size-4 rounded border-slate-300 accent-emerald-600"
          />
          <span>
            <span className="font-medium text-slate-900">Allow duplicate billing for same title</span>
            <span className="block text-xs text-slate-500">
              Leave unchecked to automatically skip learners who already have an active invoice with this exact title this term.
            </span>
          </span>
        </label>

        {/* Target Scope */}
        <div className="space-y-2.5 border-t border-slate-100 pt-3">
          <div className="space-y-1.5">
            <Label htmlFor="ef-target">Who should be billed?</Label>
            <SimpleSelect
              id="ef-target"
              value={targetType}
              onValueChange={(v) => {
                setTargetType(v as ExtraFeeTargetType);
                setErrors((prev) => ({ ...prev, target: undefined }));
              }}
              options={EXTRA_FEE_TARGETS.map((t) => ({ value: t, label: EXTRA_FEE_TARGET_LABELS[t] }))}
            />
          </div>

          {targetType === 'SCHOOL' && (
            <p className="rounded-md bg-emerald-50/70 px-3 py-2 text-xs text-emerald-800">
              This extra fee will be billed to every active learner in the school.
            </p>
          )}

          {targetType === 'LEVEL' && (
            <div className="space-y-1.5">
              <Label htmlFor="ef-level">CBE Level</Label>
              <SimpleSelect
                id="ef-level"
                value={targetLevel}
                onValueChange={setTargetLevel}
                options={CURRICULUM_LEVELS.map((l) => ({ value: l, label: CURRICULUM_LEVEL_LABELS[l] }))}
              />
            </div>
          )}

          {targetType === 'GRADE' && (
            <div className="space-y-1.5">
              <Label>Select Grades</Label>
              {sortedGrades.length === 0 ? (
                <p className="text-xs text-slate-500">No grades configured yet.</p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {sortedGrades.map((g) => {
                    const checked = selectedGradeIds.includes(g._id);
                    return (
                      <button
                        key={g._id}
                        type="button"
                        onClick={() => toggleId(selectedGradeIds, g._id, setSelectedGradeIds)}
                        className={`rounded-full px-3 py-1.5 text-xs font-medium ring-1 transition-colors ${
                          checked
                            ? 'bg-[#0F172A] text-white ring-[#0F172A]'
                            : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {g.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {targetType === 'STREAM' && (
            <div className="space-y-1.5">
              <Label>Select Streams</Label>
              {sortedStreams.length === 0 ? (
                <p className="text-xs text-slate-500">No streams configured yet.</p>
              ) : (
                <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto rounded-lg border border-slate-100 p-2">
                  {sortedStreams.map((st) => {
                    const checked = selectedStreamIds.includes(st._id);
                    const gName = gradeNameById.get(st.gradeId) ?? '';
                    return (
                      <button
                        key={st._id}
                        type="button"
                        onClick={() => toggleId(selectedStreamIds, st._id, setSelectedStreamIds)}
                        className={`rounded-full px-3 py-1.5 text-xs font-medium ring-1 transition-colors ${
                          checked
                            ? 'bg-[#0F172A] text-white ring-[#0F172A]'
                            : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        {gName ? `${gName} ${st.name}` : st.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {targetType === 'STUDENTS' && (
            <div className="space-y-2">
              <Label htmlFor="ef-student-search">Search &amp; Add Learners</Label>
              <StudentSearchPicker
                id="ef-student-search"
                value={pickerStudent}
                onSelect={handleAddStudent}
                placeholder="Type learner name or admission number…"
              />
              {selectedStudents.length > 0 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {selectedStudents.map((s) => (
                    <Badge
                      key={s._id}
                      variant="secondary"
                      className="gap-1.5 bg-slate-100 py-1 pr-1.5 pl-2.5 text-xs text-slate-800"
                    >
                      <span>
                        {s.firstName} {s.lastName} ({s.admissionNumber})
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove ${s.firstName}`}
                        onClick={() => setSelectedStudents((prev) => prev.filter((item) => item._id !== s._id))}
                        className="rounded-full p-0.5 hover:bg-slate-200"
                      >
                        <X className="size-3" />
                      </button>
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          )}

          <FieldError message={errors.target} />
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || years.length === 0} className="font-semibold">
            {saving && <Loader2 className="size-4 animate-spin" />}
            {saving ? 'Creating Invoices…' : 'Introduce Extra Fee'}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
