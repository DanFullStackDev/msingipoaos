'use client';

import { useState } from 'react';
import { FolderPlus, Loader2 } from 'lucide-react';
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
import { assessmentsApi, getErrorMessage } from '@/lib/api';
import {
  CBE_RUBRICS,
  RUBRIC_LABELS,
  TERM_NAMES,
  type AcademicYear,
  type CbeRubric,
  type LearningArea,
  type Student,
  type TermName,
} from '@/types';
import { RUBRIC_PILL_ACTIVE, RUBRIC_PILL_IDLE } from './rubricStyles';

const NONE = '__NONE__';

export function PortfolioDialog({
  open,
  onOpenChange,
  years,
  students,
  learningAreas,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  years: AcademicYear[];
  students: Student[];
  learningAreas: LearningArea[];
  onCreated: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        {open && (
          <PortfolioForm
            years={years}
            students={students}
            learningAreas={learningAreas}
            onClose={() => onOpenChange(false)}
            onCreated={onCreated}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PortfolioForm({
  years,
  students,
  learningAreas,
  onClose,
  onCreated,
}: {
  years: AcademicYear[];
  students: Student[];
  learningAreas: LearningArea[];
  onClose: () => void;
  onCreated: () => void;
}) {
  const activeYear = years.find((y) => y.isCurrent) ?? years[0];
  const activeTerm = activeYear?.terms.find((t) => t.isCurrent)?.name ?? 'Term 1';

  const [studentId, setStudentId] = useState('');
  const [yearId, setYearId] = useState(activeYear?._id ?? '');
  const [termName, setTermName] = useState<string>(activeTerm);
  const [learningAreaId, setLearningAreaId] = useState('');
  const [strandChoice, setStrandChoice] = useState(NONE);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [evidenceUrl, setEvidenceUrl] = useState('');
  const [rubric, setRubric] = useState<CbeRubric | ''>('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const selectedStudent = students.find((s) => s._id === studentId) ?? null;
  const studentLevel = selectedStudent?.currentGradeId?.level;
  const filteredLas = studentLevel
    ? learningAreas.filter((la) => la.level === studentLevel)
    : learningAreas;
  const selectedLa = learningAreas.find((la) => la._id === learningAreaId) ?? null;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);

    const next: Record<string, string> = {};
    if (!studentId) next.studentId = 'Select a learner';
    if (!learningAreaId) next.learningAreaId = 'Select a learning area';
    if (!title.trim() || title.trim().length < 2) next.title = 'Enter a project or evidence title';
    if (evidenceUrl.trim() && !/^https?:\/\//i.test(evidenceUrl.trim())) {
      next.evidenceUrl = 'URL must start with http:// or https://';
    }
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    try {
      await assessmentsApi.createPortfolio({
        studentId,
        academicYearId: yearId || undefined,
        termName: termName as TermName,
        learningAreaId,
        strandName: strandChoice === NONE ? undefined : strandChoice,
        title: title.trim(),
        description: description.trim() || undefined,
        evidenceUrl: evidenceUrl.trim() || undefined,
        rubric: rubric || undefined,
      });
      onCreated();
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
          <FolderPlus className="size-5 text-primary" /> Add Portfolio Evidence
        </DialogTitle>
        <DialogDescription>
          Record SBA projects, practical artifacts, or CSL evidence for a learner.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <ErrorAlert message={serverError} />

        <div className="space-y-1.5">
          <Label>Learner *</Label>
          <SimpleSelect
            value={studentId}
            onValueChange={(v) => {
              setStudentId(v);
              setLearningAreaId('');
              setStrandChoice(NONE);
            }}
            placeholder="Select learner"
            options={students.map((s) => ({
              value: s._id,
              label: `${s.firstName} ${s.lastName} (${s.admissionNumber}${s.currentGradeId?.name ? ` · ${s.currentGradeId.name}` : ''})`,
            }))}
          />
          <FieldError message={errors.studentId} />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Academic Year</Label>
            <SimpleSelect
              value={yearId}
              onValueChange={setYearId}
              options={years.map((y) => ({ value: y._id, label: y.name }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Term</Label>
            <SimpleSelect
              value={termName}
              onValueChange={setTermName}
              options={TERM_NAMES.map((t) => ({ value: t, label: t }))}
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Learning Area *</Label>
            <SimpleSelect
              value={learningAreaId}
              onValueChange={(v) => {
                setLearningAreaId(v);
                setStrandChoice(NONE);
              }}
              placeholder="Select learning area"
              options={filteredLas.map((la) => ({ value: la._id, label: `${la.name} (${la.code})` }))}
            />
            <FieldError message={errors.learningAreaId} />
          </div>
          <div className="space-y-1.5">
            <Label>Strand (optional)</Label>
            <SimpleSelect
              value={strandChoice}
              onValueChange={setStrandChoice}
              disabled={!selectedLa || selectedLa.strands.length === 0}
              options={[
                { value: NONE, label: 'None / General' },
                ...(selectedLa?.strands.map((s) => ({ value: s.name, label: s.name })) ?? []),
              ]}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="pf-title">Project / Evidence Title *</Label>
          <Input
            id="pf-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Pre-Technical Woodwork Model"
            className="h-10"
          />
          <FieldError message={errors.title} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="pf-desc">Description (optional)</Label>
          <Textarea
            id="pf-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Summarize the learner’s competency, materials, or CSL impact…"
            className="min-h-20 text-sm"
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="pf-url">Evidence URL (optional)</Label>
          <Input
            id="pf-url"
            type="url"
            value={evidenceUrl}
            onChange={(e) => setEvidenceUrl(e.target.value)}
            placeholder="https://res.cloudinary.com/..."
            className="h-10"
          />
          <FieldError message={errors.evidenceUrl} />
        </div>

        <div className="space-y-1.5">
          <Label>Rubric (optional)</Label>
          <div className="flex flex-wrap items-center gap-2">
            {CBE_RUBRICS.map((code) => {
              const active = rubric === code;
              return (
                <button
                  key={code}
                  type="button"
                  title={RUBRIC_LABELS[code]}
                  onClick={() => setRubric(active ? '' : code)}
                  className={`h-9 rounded-md border px-3 text-xs font-bold transition-colors ${
                    active ? RUBRIC_PILL_ACTIVE[code] : RUBRIC_PILL_IDLE[code]
                  }`}
                >
                  {code}
                </button>
              );
            })}
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            {saving ? 'Saving…' : 'Save Portfolio Item'}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
