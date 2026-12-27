'use client';

import { useCallback, useState } from 'react';
import { Loader2, Pencil, Plus, ReceiptText, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog, ErrorAlert, SimpleSelect } from '@/components/academics/shared';
import { useAsync } from '@/hooks/useAsync';
import { financeApi } from '@/lib/api';
import { formatKes } from '@/lib/format';
import {
  CURRICULUM_LEVELS,
  CURRICULUM_LEVEL_LABELS,
  FEE_BOARDING_LABELS,
  TERM_NAMES,
  type AcademicYear,
  type CurriculumLevel,
  type FeeStructure,
  type Grade,
  type TermName,
} from '@/types';
import { FeeStructureDialog } from './FeeStructureDialog';

export function FeeStructuresTab({
  years,
  grades,
}: {
  years: AcademicYear[];
  grades: Grade[];
}) {
  const [termFilter, setTermFilter] = useState('ALL');
  const [levelFilter, setLevelFilter] = useState('ALL');

  const fetcher = useCallback(
    () =>
      financeApi.listFeeStructures({
        termName: termFilter === 'ALL' ? undefined : (termFilter as TermName),
        level: levelFilter === 'ALL' ? undefined : (levelFilter as CurriculumLevel),
      }),
    [termFilter, levelFilter],
  );
  const { data: feeStructures, loading, error, reload } = useAsync(fetcher);

  const [dialog, setDialog] = useState<{ open: boolean; feeStructure: FeeStructure | null }>({
    open: false,
    feeStructure: null,
  });
  const [toDelete, setToDelete] = useState<FeeStructure | null>(null);

  const list = feeStructures ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-40">
            <SimpleSelect
              value={termFilter}
              onValueChange={setTermFilter}
              options={[
                { value: 'ALL', label: 'All terms' },
                ...TERM_NAMES.map((t) => ({ value: t, label: t })),
              ]}
            />
          </div>
          <div className="w-48">
            <SimpleSelect
              value={levelFilter}
              onValueChange={setLevelFilter}
              options={[
                { value: 'ALL', label: 'All levels' },
                ...CURRICULUM_LEVELS.map((l) => ({ value: l, label: CURRICULUM_LEVEL_LABELS[l] })),
              ]}
            />
          </div>
        </div>

        <Button
          className="h-10 self-start font-semibold sm:self-auto"
          onClick={() => setDialog({ open: true, feeStructure: null })}
        >
          <Plus className="size-4" /> New Fee Structure
        </Button>
      </div>

      <ErrorAlert message={error} />

      {loading && !feeStructures ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
          <Loader2 className="size-4 animate-spin" /> Loading fee structures…
        </div>
      ) : list.length === 0 ? (
        <Card className="items-center gap-2 bg-white px-6 py-14 text-center">
          <ReceiptText className="size-8 text-slate-300" />
          <p className="font-medium text-slate-900">No fee structures yet</p>
          <p className="max-w-md text-sm text-slate-500">
            Create itemized term fee structures for Pre-Primary, Lower Primary, Upper Primary, or Junior School before generating invoices.
          </p>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {list.map((fs) => {
            const totalAll = fs.items.reduce((acc, it) => acc + it.amount, 0);
            return (
              <Card key={fs._id} className="flex flex-col gap-3 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="space-y-1.5">
                    <h3 className="text-base font-semibold text-slate-900">
                      {fs.gradeId ? `${fs.gradeId.name} — ` : ''}
                      {CURRICULUM_LEVEL_LABELS[fs.level]}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge className="bg-[#0F172A] text-white">
                        {fs.academicYearId?.name ?? 'Year'} · {fs.termName}
                      </Badge>
                      <Badge variant="secondary">{FEE_BOARDING_LABELS[fs.boardingStatus]}</Badge>
                      {fs.gradeId && (
                        <Badge className="bg-amber-50 text-amber-800 ring-1 ring-amber-200">
                          Grade override
                        </Badge>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Edit fee structure"
                      onClick={() => setDialog({ open: true, feeStructure: fs })}
                    >
                      <Pencil className="size-4" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Delete fee structure"
                      className="text-red-600 hover:text-red-700"
                      onClick={() => setToDelete(fs)}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>

                <ul className="divide-y divide-slate-100 rounded-lg border border-slate-100 bg-slate-50/50">
                  {fs.items.map((item, idx) => (
                    <li key={`${item.name}-${idx}`} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                      <div className="flex items-center gap-2">
                        <span className="text-slate-800">{item.name}</span>
                        {item.isOptional && (
                          <Badge variant="outline" className="text-[11px] font-normal text-slate-500">
                            Optional
                          </Badge>
                        )}
                      </div>
                      <span className="font-medium text-slate-900">{formatKes(item.amount)}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-auto flex items-center justify-between border-t border-slate-100 pt-2.5 text-sm">
                  <span className="text-slate-500">
                    Total mandatory
                    {totalAll > fs.totalMandatoryAmount && (
                      <span className="ml-1 text-xs text-slate-400">
                        (all items: {formatKes(totalAll)})
                      </span>
                    )}
                  </span>
                  <span className="text-base font-bold text-emerald-700">
                    {formatKes(fs.totalMandatoryAmount)}
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <FeeStructureDialog
        open={dialog.open}
        feeStructure={dialog.feeStructure}
        years={years}
        grades={grades}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        onSaved={reload}
      />

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(open) => !open && setToDelete(null)}
        title="Delete fee structure?"
        description="Existing invoices created from this fee structure will not be affected."
        onConfirm={async () => {
          await financeApi.deleteFeeStructure(toDelete!._id);
          reload();
        }}
      />
    </div>
  );
}
