'use client';

import { useCallback } from 'react';
import { GraduationCap, Loader2, Printer } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/dialog';
import { ErrorAlert } from '@/components/academics/shared';
import { useAsync } from '@/hooks/useAsync';
import { financeApi } from '@/lib/api';
import { formatDate, formatKes } from '@/lib/format';
import { PAYMENT_METHOD_LABELS } from '@/types';

export function LearnerStatementDialog({
  open,
  onOpenChange,
  studentId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  studentId: string | null;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-3xl">
        {open && studentId && (
          <LearnerStatementBody studentId={studentId} onClose={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function LearnerStatementBody({
  studentId,
  onClose,
}: {
  studentId: string;
  onClose: () => void;
}) {
  const fetcher = useCallback(() => financeApi.getStatement(studentId), [studentId]);
  const { data, loading, error } = useAsync(fetcher);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500">
        <Loader2 className="size-4 animate-spin" /> Loading full fee statement…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4 py-6">
        <ErrorAlert message={error ?? 'Could not load learner fee statement.'} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </div>
    );
  }

  const { school, student, entries, summary, generatedAt } = data;
  const studentName = student
    ? [student.firstName, student.middleName, student.lastName].filter(Boolean).join(' ')
    : 'Learner';

  return (
    <>
      <div id="printable-statement" className="space-y-5 p-2">
        {/* Letterhead */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="flex items-center gap-3">
            <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-[#0F172A] text-emerald-400">
              <GraduationCap className="size-6" />
            </span>
            <div>
              <h3 className="text-lg font-bold text-slate-900">{school?.name ?? 'MsingiPoaOS School'}</h3>
              <p className="text-xs text-slate-500">
                {[school?.code ? `Code: ${school.code}` : null, school?.address, school?.phone, school?.email]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Full Learner Fee Statement
            </p>
            <p className="text-xs text-slate-400">Generated {formatDate(generatedAt)}</p>
          </div>
        </div>

        {/* Learner Details */}
        <div className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5 text-xs sm:grid-cols-4">
          <div>
            <p className="text-slate-500">Learner</p>
            <p className="font-semibold text-slate-900">{studentName}</p>
          </div>
          <div>
            <p className="text-slate-500">Admission No</p>
            <p className="font-mono font-semibold text-slate-900">{student?.admissionNumber ?? '—'}</p>
          </div>
          <div>
            <p className="text-slate-500">Class / Stream</p>
            <p className="font-semibold text-slate-900">
              {[student?.currentGradeId?.name, student?.currentStreamId?.name].filter(Boolean).join(' ') || '—'}
            </p>
          </div>
          <div>
            <p className="text-slate-500">NEMIS UPI</p>
            <p className="font-mono font-semibold text-slate-900">{student?.upi || '—'}</p>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-3 gap-3 text-center sm:text-left">
          <div className="rounded-lg border border-slate-200 p-3">
            <p className="text-[11px] font-medium text-slate-500 uppercase">Mandatory Billed</p>
            <p className="mt-0.5 text-lg font-bold text-slate-900">{formatKes(summary.totalBilled)}</p>
          </div>
          <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3">
            <p className="text-[11px] font-medium text-emerald-800 uppercase">Total Paid</p>
            <p className="mt-0.5 text-lg font-bold text-emerald-700">{formatKes(summary.totalPaid)}</p>
          </div>
          <div
            className={`rounded-lg border p-3 ${
              summary.netBalance > 0 ? 'border-red-200 bg-red-50/60' : 'border-emerald-200 bg-emerald-50/60'
            }`}
          >
            <p className="text-[11px] font-medium text-slate-600 uppercase">Net Balance</p>
            <p
              className={`mt-0.5 text-lg font-bold ${
                summary.netBalance > 0 ? 'text-red-600' : 'text-emerald-700'
              }`}
            >
              {formatKes(summary.netBalance)}
            </p>
          </div>
        </div>

        {summary.optionalBilled > 0 && (
          <p className="text-xs text-slate-600">
            Optional Extra Fees (tracked separately):{' '}
            <strong>{formatKes(summary.optionalBilled)}</strong> billed ·{' '}
            <strong className="text-emerald-700">{formatKes(summary.optionalPaid)}</strong> paid ·{' '}
            <strong className="text-amber-700">{formatKes(summary.optionalBalance)}</strong> optional balance
          </p>
        )}

        {/* Chronological Ledger */}
        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold tracking-wide text-slate-600 uppercase">
              <tr>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Ref</th>
                <th className="px-3 py-2">Description</th>
                <th className="px-3 py-2 text-right">Debit</th>
                <th className="px-3 py-2 text-right">Credit</th>
                <th className="px-3 py-2 text-right">Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {entries.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-8 text-center text-slate-500">
                    No invoices or payments recorded for this learner yet.
                  </td>
                </tr>
              ) : (
                entries.map((entry) => (
                  <tr key={entry.id} className={entry.isOptional ? 'bg-amber-50/30' : undefined}>
                    <td className="whitespace-nowrap px-3 py-2 text-slate-600">
                      {formatDate(entry.date)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 font-mono text-[11px] text-slate-700">
                      {entry.reference}
                    </td>
                    <td className="px-3 py-2 text-slate-900">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-medium">{entry.description}</span>
                        {entry.isOptional && (
                          <Badge className="bg-amber-50 px-1.5 py-0 text-[10px] text-amber-800 ring-1 ring-amber-200">
                            Optional
                          </Badge>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-500">
                        {[entry.termLabel, entry.method ? PAYMENT_METHOD_LABELS[entry.method] : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-medium text-slate-900">
                      {entry.debit > 0 ? formatKes(entry.debit) : '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-medium text-emerald-700">
                      {entry.credit > 0 ? formatKes(entry.credit) : '—'}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-right font-semibold text-slate-900">
                      {formatKes(entry.runningBalance)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <p className="border-t border-slate-200 pt-3 text-center text-[11px] text-slate-400">
          Official Statement generated by MsingiPoaOS · All amounts in Kenyan Shillings (KES).
        </p>
      </div>

      <DialogFooter className="no-print">
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
        <Button onClick={() => window.print()} className="font-semibold">
          <Printer className="size-4" /> Print / Save PDF
        </Button>
      </DialogFooter>
    </>
  );
}
