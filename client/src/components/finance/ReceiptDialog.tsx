'use client';

import { AlertTriangle, CheckCircle2, GraduationCap, Printer, RotateCcw } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogFooter,
} from '@/components/ui/dialog';
import { formatDateTime, formatKes } from '@/lib/format';
import { useAuthStore } from '@/store/authStore';
import { PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS, type Payment, type PaymentStatus } from '@/types';

const STATUS_BADGE: Record<PaymentStatus, string> = {
  SUCCESS: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  PENDING: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
  NEEDS_REVIEW: 'bg-orange-50 text-orange-800 ring-1 ring-orange-300',
  FAILED: 'bg-red-50 text-red-700 ring-1 ring-red-200',
  REVERSED: 'bg-slate-100 text-slate-600 ring-1 ring-slate-300',
};

export function ReceiptDialog({
  open,
  onOpenChange,
  payment,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  payment: Payment | null;
}) {
  const school = useAuthStore((s) => s.school);

  if (!payment) return null;

  const studentName = payment.studentId
    ? [payment.studentId.firstName, payment.studentId.middleName, payment.studentId.lastName]
        .filter(Boolean)
        .join(' ')
    : 'Learner';

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <div id="printable-receipt" className="space-y-5 p-2">
          {/* Header */}
          <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="flex items-center gap-3">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-[#0F172A] text-emerald-400">
                <GraduationCap className="size-6" />
              </span>
              <div>
                <h3 className="text-lg font-bold text-slate-900">{school?.name ?? 'MsingiPoaOS School'}</h3>
                {school?.code && <p className="text-xs text-slate-500">School Code: {school.code}</p>}
              </div>
            </div>
            <div className="text-right">
              <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Official Receipt</p>
              <p className="font-mono text-sm font-semibold text-slate-900">{payment.receiptNumber}</p>
            </div>
          </div>

          {/* Status & Amount Banner */}
          <div
            className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border p-4 ${
              payment.status === 'NEEDS_REVIEW'
                ? 'border-orange-200 bg-orange-50/80'
                : 'border-emerald-200 bg-emerald-50/70'
            }`}
          >
            <div>
              <p
                className={`text-xs font-medium uppercase ${
                  payment.status === 'NEEDS_REVIEW' ? 'text-orange-800' : 'text-emerald-800'
                }`}
              >
                Amount Paid
              </p>
              <p
                className={`text-2xl font-bold tracking-tight ${
                  payment.status === 'NEEDS_REVIEW' ? 'text-orange-950' : 'text-emerald-900'
                }`}
              >
                {formatKes(payment.amount)}
              </p>
            </div>
            <Badge className={STATUS_BADGE[payment.status]}>
              {payment.status === 'SUCCESS' && <CheckCircle2 className="size-3.5" />}
              {payment.status === 'NEEDS_REVIEW' && <AlertTriangle className="size-3.5" />}
              {payment.status === 'REVERSED' && <RotateCcw className="size-3.5" />}
              {PAYMENT_STATUS_LABELS[payment.status]}
            </Badge>
          </div>

          {payment.status === 'REVERSED' && (
            <div className="flex items-start gap-2 rounded-md border border-slate-300 bg-slate-100 p-3 text-xs text-slate-800">
              <RotateCcw className="mt-0.5 size-4 shrink-0 text-slate-600" />
              <div className="space-y-0.5">
                <p className="font-semibold">Payment Reversed</p>
                {payment.reversalReason && <p>{payment.reversalReason}</p>}
                {payment.reversedAt && (
                  <p className="text-[11px] text-slate-500">Reversed on {formatDateTime(payment.reversedAt)}</p>
                )}
              </div>
            </div>
          )}

          {payment.reviewReason && (
            <div className="flex items-start gap-2 rounded-md border border-orange-200 bg-orange-50 p-3 text-xs text-orange-900">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-orange-600" />
              <div className="space-y-0.5">
                <p className="font-semibold">Flagged for Bursar Review</p>
                <p>{payment.reviewReason}</p>
                {typeof payment.excessAmount === 'number' && payment.excessAmount > 0 && (
                  <p className="font-medium">Excess amount: {formatKes(payment.excessAmount)}</p>
                )}
              </div>
            </div>
          )}

          {/* Details */}
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-slate-500">Learner Name</dt>
              <dd className="font-medium text-slate-900">{studentName}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Admission Number</dt>
              <dd className="font-mono font-medium text-slate-900">
                {payment.studentId?.admissionNumber ?? '—'}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Invoice</dt>
              <dd className="font-mono font-medium text-slate-900">
                {payment.invoiceId?.invoiceNumber ?? '—'}
                {payment.invoiceId?.title && (
                  <span className="block font-sans text-xs font-normal text-slate-600">
                    {payment.invoiceId.title}
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Term</dt>
              <dd className="font-medium text-slate-900">{payment.invoiceId?.termName ?? '—'}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Payment Method</dt>
              <dd className="font-medium text-slate-900">{PAYMENT_METHOD_LABELS[payment.method]}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Reference Code</dt>
              <dd className="break-all font-mono text-xs font-medium text-slate-900">{payment.reference}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Date Paid</dt>
              <dd className="font-medium text-slate-900">
                {formatDateTime(payment.paidAt ?? payment.createdAt)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Invoice Balance Remaining</dt>
              <dd className="font-semibold text-slate-900">
                {payment.invoiceId ? formatKes(payment.invoiceId.balance) : '—'}
              </dd>
            </div>
          </dl>

          {payment.notes && (
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
              <span className="font-semibold">Notes:</span> {payment.notes}
            </div>
          )}

          <p className="border-t border-slate-200 pt-3 text-center text-xs text-slate-400">
            Generated by MsingiPoaOS · Keep this receipt for your records.
          </p>
        </div>

        <DialogFooter className="no-print">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button onClick={() => window.print()} className="font-semibold">
            <Printer className="size-4" /> Print Receipt
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
