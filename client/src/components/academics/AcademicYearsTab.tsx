'use client';

import { useCallback, useState } from 'react';
import { Archive, ArchiveRestore, CalendarCheck, CalendarDays, Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { useAsync } from '@/hooks/useAsync';
import { academicsApi, getErrorMessage } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useAcademicStore } from '@/store/academicStore';
import type { AcademicYear, TermName } from '@/types';
import { ConfirmDialog, ErrorAlert } from './shared';
import { YearDialog } from './YearDialog';

export function AcademicYearsTab({ canWrite }: { canWrite: boolean }) {
  const fetcher = useCallback(() => academicsApi.listYears(), []);
  const { data: years, loading, error, reload } = useAsync(fetcher);

  const [dialog, setDialog] = useState<{ open: boolean; year: AcademicYear | null }>({ open: false, year: null });
  const [toDelete, setToDelete] = useState<AcademicYear | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  async function run(key: string, fn: () => Promise<unknown>) {
    setBusyKey(key);
    setActionError(null);
    try {
      await fn();
      reload();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setBusyKey(null);
    }
  }

  function activate(year: AcademicYear, termName?: TermName) {
    void run(`${year._id}:${termName ?? 'year'}`, async () => {
      const updated = await academicsApi.activateYear(year._id, termName);
      // Keep the navbar badge in sync immediately.
      useAcademicStore.getState().setCurrent({
        year: { _id: updated._id, name: updated.name },
        term: updated.terms.find((t) => t.isCurrent) ?? null,
      });
    });
  }

  function setStatus(year: AcademicYear, status: 'ACTIVE' | 'ARCHIVED') {
    void run(`${year._id}:status`, async () => {
      await academicsApi.updateYear(year._id, { status });
      if (status === 'ARCHIVED' && year.isCurrent) {
        useAcademicStore.getState().setCurrent({ year: null, term: null });
      }
    });
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-500">
          Only one academic year and one term can be active at a time. The active term appears in the top bar.
        </p>
        {canWrite && (
          <Button className="h-10 self-start font-semibold sm:self-auto" onClick={() => setDialog({ open: true, year: null })}>
            <Plus className="size-4" /> New academic year
          </Button>
        )}
      </div>

      <ErrorAlert message={error ?? actionError} />

      {loading && !years ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
          <Loader2 className="size-4 animate-spin" /> Loading academic years…
        </div>
      ) : years && years.length === 0 ? (
        <Card className="items-center bg-white py-14 text-center">
          <CalendarDays className="size-8 text-slate-300" />
          <p className="font-medium text-slate-900">No academic years yet</p>
          <p className="text-sm text-slate-500">
            {canWrite ? 'Create your first academic year with its three terms.' : 'The school admin has not created one yet.'}
          </p>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {years?.map((year) => {
            const archived = year.status === 'ARCHIVED';
            return (
              <Card key={year._id} className={`gap-0 bg-white p-0 ${year.isCurrent ? 'ring-2 ring-emerald-500/60' : ''}`}>
                <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 p-4">
                  <h3 className="text-lg font-semibold text-slate-900">{year.name}</h3>
                  {year.isCurrent && <Badge className="bg-emerald-500 text-white">Active year</Badge>}
                  {archived && <Badge variant="secondary">Archived</Badge>}

                  {canWrite && (
                    <div className="ml-auto flex items-center gap-1">
                      {!year.isCurrent && !archived && (
                        <Button
                          size="sm"
                          className="h-8 font-semibold"
                          disabled={busyKey !== null}
                          onClick={() => activate(year)}
                        >
                          {busyKey === `${year._id}:year` ? <Loader2 className="size-3.5 animate-spin" /> : <CalendarCheck className="size-3.5" />}
                          Set active
                        </Button>
                      )}
                      <Button variant="ghost" size="icon-sm" aria-label="Edit year" onClick={() => setDialog({ open: true, year })}>
                        <Pencil className="size-4" />
                      </Button>
                      {archived ? (
                        <Button variant="ghost" size="icon-sm" aria-label="Restore year" disabled={busyKey !== null} onClick={() => setStatus(year, 'ACTIVE')}>
                          <ArchiveRestore className="size-4" />
                        </Button>
                      ) : (
                        <Button variant="ghost" size="icon-sm" aria-label="Archive year" disabled={busyKey !== null} onClick={() => setStatus(year, 'ARCHIVED')}>
                          <Archive className="size-4" />
                        </Button>
                      )}
                      {!year.isCurrent && (
                        <Button variant="ghost" size="icon-sm" aria-label="Delete year" className="text-red-600 hover:text-red-700" onClick={() => setToDelete(year)}>
                          <Trash2 className="size-4" />
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                <ul className="divide-y divide-slate-100">
                  {year.terms.map((term) => (
                    <li key={term.name} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium text-slate-900">{term.name}</span>
                          {term.isCurrent && year.isCurrent && <Badge className="bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">Active term</Badge>}
                        </div>
                        <p className="text-xs text-slate-500">
                          {formatDate(term.startDate)} → {formatDate(term.endDate)}
                        </p>
                      </div>
                      {canWrite && !archived && !(year.isCurrent && term.isCurrent) && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8"
                          disabled={busyKey !== null}
                          onClick={() => activate(year, term.name)}
                        >
                          {busyKey === `${year._id}:${term.name}` && <Loader2 className="size-3.5 animate-spin" />}
                          Set active term
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </Card>
            );
          })}
        </div>
      )}

      <YearDialog
        open={dialog.open}
        year={dialog.year}
        onOpenChange={(open) => setDialog((d) => ({ ...d, open }))}
        onSaved={reload}
      />

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(open) => !open && setToDelete(null)}
        title={`Delete academic year ${toDelete?.name ?? ''}?`}
        description="This permanently removes the year and its term dates. This cannot be undone."
        onConfirm={async () => {
          await academicsApi.deleteYear(toDelete!._id);
          reload();
        }}
      />
    </div>
  );
}
