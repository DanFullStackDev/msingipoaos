'use client';

import { useCallback, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Printer,
  ReceiptText,
  RotateCcw,
  Search,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ConfirmDialog, ErrorAlert, SimpleSelect } from '@/components/academics/shared';
import { useAsync } from '@/hooks/useAsync';
import { financeApi, getErrorMessage, triggerBlobDownload } from '@/lib/api';
import { formatDateTime, formatKes } from '@/lib/format';
import {
  PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUSES,
  PAYMENT_STATUS_LABELS,
  type Payment,
  type PaymentMethod,
  type PaymentStatus,
} from '@/types';
import { ReceiptDialog } from './ReceiptDialog';

const STATUS_BADGE: Record<PaymentStatus, string> = {
  SUCCESS: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  PENDING: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  NEEDS_REVIEW: 'bg-orange-50 text-orange-800 ring-1 ring-orange-300',
  FAILED: 'bg-red-50 text-red-700 ring-1 ring-red-200',
  REVERSED: 'bg-slate-100 text-slate-600 ring-1 ring-slate-300',
};

export function PaymentsTab({
  refreshToken = 0,
  onMutated,
  onQuickPay,
}: {
  refreshToken?: number;
  onMutated?: () => void;
  onQuickPay?: () => void;
}) {
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [receipt, setReceipt] = useState<Payment | null>(null);
  const [reverseTarget, setReverseTarget] = useState<Payment | null>(null);
  const [resolveTarget, setResolveTarget] = useState<Payment | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fetcher = useCallback(() => {
    void refreshToken;
    return financeApi.listPayments({
      page,
      limit: 25,
      method: methodFilter === 'ALL' ? undefined : (methodFilter as PaymentMethod),
      status: statusFilter === 'ALL' ? undefined : (statusFilter as PaymentStatus),
      search: appliedSearch || undefined,
    });
  }, [page, methodFilter, statusFilter, appliedSearch, refreshToken]);

  const { data, loading, error, reload } = useAsync(fetcher);
  const payments = data?.payments ?? [];
  const pagination = data?.pagination ?? { page: 1, limit: 25, total: 0, totalPages: 1 };
  const hasFilters = Boolean(appliedSearch || methodFilter !== 'ALL' || statusFilter !== 'ALL');

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAppliedSearch(searchInput.trim());
    setPage(1);
  }

  async function handleExportPayments() {
    setExportError(null);
    setExporting(true);
    try {
      const { blob, filename } = await financeApi.downloadPaymentsCsv({
        method: methodFilter === 'ALL' ? undefined : (methodFilter as PaymentMethod),
        status: statusFilter === 'ALL' ? undefined : (statusFilter as PaymentStatus),
      });
      triggerBlobDownload(blob, filename);
    } catch (err) {
      setExportError(getErrorMessage(err));
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-500">
          {pagination.total} payment{pagination.total === 1 ? '' : 's'}
          {hasFilters ? ' matching filters' : ' in the immutable ledger'}.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="h-10 font-medium"
            disabled={exporting}
            onClick={() => void handleExportPayments()}
          >
            {exporting ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
            Export Payments CSV
          </Button>
          {onQuickPay && (
            <Button className="h-10 font-semibold" onClick={onQuickPay}>
              <Banknote className="size-4" /> + Record Payment
            </Button>
          )}
        </div>
      </div>

      <Card className="bg-white p-3">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
          <form onSubmit={handleSearchSubmit} className="flex flex-1 gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search receipt, reference, learner name, or adm no…"
                className="h-10 pl-9"
              />
            </div>
            <Button type="submit" variant="outline" className="h-10">
              Search
            </Button>
          </form>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:items-center">
            <div className="lg:w-44">
              <SimpleSelect
                value={methodFilter}
                onValueChange={(v) => {
                  setMethodFilter(v);
                  setPage(1);
                }}
                options={[
                  { value: 'ALL', label: 'All methods' },
                  ...PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m] })),
                ]}
              />
            </div>
            <div className="lg:w-40">
              <SimpleSelect
                value={statusFilter}
                onValueChange={(v) => {
                  setStatusFilter(v);
                  setPage(1);
                }}
                options={[
                  { value: 'ALL', label: 'All statuses' },
                  ...PAYMENT_STATUSES.map((s) => ({ value: s, label: PAYMENT_STATUS_LABELS[s] })),
                ]}
              />
            </div>
            <Button
              type="button"
              variant={statusFilter === 'NEEDS_REVIEW' ? 'default' : 'outline'}
              size="sm"
              className={`h-10 gap-1.5 ${
                statusFilter === 'NEEDS_REVIEW'
                  ? 'bg-orange-600 text-white hover:bg-orange-700'
                  : 'border-orange-200 text-orange-800 hover:bg-orange-50'
              }`}
              onClick={() => {
                setStatusFilter((curr) => (curr === 'NEEDS_REVIEW' ? 'ALL' : 'NEEDS_REVIEW'));
                setPage(1);
              }}
            >
              <AlertTriangle className="size-3.5" /> Needs Review
            </Button>
          </div>

          {hasFilters && (
            <Button
              variant="ghost"
              size="sm"
              className="h-10"
              onClick={() => {
                setSearchInput('');
                setAppliedSearch('');
                setMethodFilter('ALL');
                setStatusFilter('ALL');
                setPage(1);
              }}
            >
              <X className="size-4" /> Clear
            </Button>
          )}
        </div>
      </Card>

      {notice && (
        <div className="flex items-start justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
            <span>{notice}</span>
          </div>
          <button type="button" aria-label="Dismiss" onClick={() => setNotice(null)}>
            <X className="size-4 text-emerald-700" />
          </button>
        </div>
      )}

      <ErrorAlert message={error ?? exportError} />

      <Card className="overflow-hidden bg-white p-0">
        {loading && !data ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="size-4 animate-spin" /> Loading payment ledger…
          </div>
        ) : payments.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center">
            <ReceiptText className="size-8 text-slate-300" />
            <p className="font-medium text-slate-900">No payments recorded yet</p>
            <p className="text-sm text-slate-500">
              Payments recorded by the Bursar (M-Pesa, Bank, Cash, or Cheque) will appear here.
            </p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Receipt No</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Learner</TableHead>
                <TableHead>Invoice</TableHead>
                <TableHead>Method</TableHead>
                <TableHead>Reference</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Receipt</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {payments.map((p) => {
                const studentName = p.studentId
                  ? [p.studentId.firstName, p.studentId.middleName, p.studentId.lastName]
                      .filter(Boolean)
                      .join(' ')
                  : 'Learner';
                return (
                  <TableRow
                    key={p._id}
                    className={
                      p.status === 'NEEDS_REVIEW'
                        ? 'bg-orange-50/40'
                        : p.status === 'REVERSED'
                          ? 'bg-slate-50/70 opacity-80'
                          : undefined
                    }
                  >
                    <TableCell className="font-mono text-xs font-medium text-slate-800">
                      {p.receiptNumber}
                    </TableCell>
                    <TableCell className="text-xs text-slate-600">
                      {formatDateTime(p.paidAt ?? p.createdAt)}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium text-slate-900">{studentName}</div>
                      <div className="font-mono text-xs text-slate-500">
                        {p.studentId?.admissionNumber ?? ''}
                      </div>
                    </TableCell>
                    <TableCell className="text-xs text-slate-600">
                      <div className="font-mono">{p.invoiceId?.invoiceNumber ?? '—'}</div>
                      {p.invoiceId?.title && (
                        <div className="max-w-36 truncate text-[11px] font-medium text-slate-500" title={p.invoiceId.title}>
                          {p.invoiceId.title}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{PAYMENT_METHOD_LABELS[p.method]}</Badge>
                    </TableCell>
                    <TableCell className="max-w-44 truncate font-mono text-xs text-slate-600">
                      {p.reference}
                    </TableCell>
                    <TableCell className="text-right font-semibold text-slate-900">
                      <div className={p.status === 'REVERSED' ? 'line-through text-slate-400' : undefined}>
                        {formatKes(p.amount)}
                      </div>
                      {typeof p.excessAmount === 'number' && p.excessAmount > 0 && (
                        <div className="text-[11px] font-medium text-orange-700">
                          Excess: {formatKes(p.excessAmount)}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge className={STATUS_BADGE[p.status]}>
                        {p.status === 'NEEDS_REVIEW' && <AlertTriangle className="size-3" />}
                        {p.status === 'REVERSED' && <RotateCcw className="size-3" />}
                        {PAYMENT_STATUS_LABELS[p.status]}
                      </Badge>
                      {p.reviewReason && (
                        <p className="mt-1 max-w-56 text-[11px] leading-snug text-orange-800">
                          {p.reviewReason}
                        </p>
                      )}
                      {p.reversalReason && (
                        <p className="mt-1 max-w-56 text-[11px] leading-snug text-slate-600">
                          Reversed: {p.reversalReason}
                        </p>
                      )}
                      {p.resolutionNote && (
                        <p className="mt-1 max-w-56 text-[11px] leading-snug text-emerald-700">
                          Resolved: {p.resolutionNote}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-1">
                        {p.status === 'NEEDS_REVIEW' && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1 border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                            onClick={() => setResolveTarget(p)}
                          >
                            <CheckCircle2 className="size-3.5" /> Resolve
                          </Button>
                        )}
                        {p.status === 'SUCCESS' && p.method !== 'PAYSTACK' && (
                          <Button
                            variant="outline"
                            size="sm"
                            className="h-8 gap-1 border-red-200 text-red-700 hover:bg-red-50"
                            onClick={() => setReverseTarget(p)}
                          >
                            <RotateCcw className="size-3.5" /> Reverse
                          </Button>
                        )}
                        <Button variant="outline" size="sm" className="h-8 gap-1" onClick={() => setReceipt(p)}>
                          <Printer className="size-3.5" /> Receipt
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}

        {pagination.totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 px-4 py-3 text-sm text-slate-600">
            <span>
              Page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong> (
              {pagination.total} total)
            </span>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={pagination.page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="size-4" /> Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={pagination.page >= pagination.totalPages || loading}
                onClick={() => setPage((p) => p + 1)}
              >
                Next <ChevronRight className="size-4" />
              </Button>
            </div>
          </div>
        )}
      </Card>

      <ReceiptDialog
        open={!!receipt}
        onOpenChange={(open) => !open && setReceipt(null)}
        payment={receipt}
      />

      <ConfirmDialog
        open={!!reverseTarget}
        onOpenChange={(open) => !open && setReverseTarget(null)}
        title={`Reverse payment ${reverseTarget?.receiptNumber ?? ''}?`}
        description="The receipt stays permanently in the audit ledger as REVERSED, the invoice balance is restored, and the reference code can be re-recorded on the right learner."
        confirmLabel="Reverse Payment"
        reasonLabel="Reversal reason"
        reasonPlaceholder="e.g. Recorded under wrong sibling; re-entering against Adm 204"
        onConfirm={async (reason) => {
          const res = await financeApi.reversePayment(reverseTarget!._id, reason ?? '');
          setNotice(res.message);
          reload();
          onMutated?.();
        }}
      />

      <ConfirmDialog
        open={!!resolveTarget}
        onOpenChange={(open) => !open && setResolveTarget(null)}
        title={`Resolve review for ${resolveTarget?.receiptNumber ?? ''}?`}
        description="Confirm that this flagged payment has been reconciled by the Bursar and mark it as SUCCESS."
        confirmLabel="Mark Resolved"
        confirmVariant="default"
        reasonLabel="Resolution note"
        reasonPlaceholder="e.g. Excess KES 500 refunded to parent via M-Pesa ref..."
        onConfirm={async (note) => {
          const res = await financeApi.resolvePayment(resolveTarget!._id, note ?? '');
          setNotice(res.message);
          reload();
          onMutated?.();
        }}
      />
    </div>
  );
}
