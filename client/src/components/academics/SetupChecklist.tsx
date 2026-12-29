'use client';

import { CheckCircle2, Circle, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export interface SetupChecklistStatus {
  hasActiveYear: boolean;
  hasGradesAndAreas: boolean;
  allGradesHaveStreams: boolean;
}

export function SetupChecklist({
  status,
  onLaunchWizard,
}: {
  status: SetupChecklistStatus;
  onLaunchWizard: () => void;
}) {
  const steps = [
    { key: 'year', label: 'Active Academic Year & Term', done: status.hasActiveYear },
    { key: 'cbe', label: 'CBE Grades & Learning Areas', done: status.hasGradesAndAreas },
    { key: 'streams', label: 'At least 1 Stream per Grade', done: status.allGradesHaveStreams },
  ];
  const doneCount = steps.filter((s) => s.done).length;
  if (doneCount === steps.length) return null;

  const pct = Math.round((doneCount / steps.length) * 100);

  return (
    <Card className="border-emerald-200 bg-white p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-slate-900">School Setup Checklist</h3>
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
              {doneCount} / {steps.length} complete
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Finish these quick steps so admissions, attendance, fees, and CBE assessments work smoothly.
          </p>
        </div>

        <Button onClick={onLaunchWizard} className="h-9 shrink-0 font-semibold">
          <Sparkles className="size-4" /> Launch 60-Second Setup Wizard
        </Button>
      </div>

      <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-100">
        <div
          className="h-full rounded-full bg-emerald-500 transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-3">
        {steps.map((step) => (
          <div
            key={step.key}
            className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium ${
              step.done
                ? 'border-emerald-200 bg-emerald-50/70 text-emerald-800'
                : 'border-slate-200 bg-slate-50 text-slate-700'
            }`}
          >
            {step.done ? (
              <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
            ) : (
              <Circle className="size-4 shrink-0 text-slate-400" />
            )}
            <span>{step.label}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}
