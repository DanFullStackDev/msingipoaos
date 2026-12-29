'use client';

import { useCallback, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, Loader2, Printer, ReceiptText, Search, X } from 'lucide-react';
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
import { ErrorAlert, SimpleSelect } from '@/components/academics/shared';
import { useAsync } from '@/hooks/useAsync';
import { financeApi } from '@/lib/api';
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
};

export function PaymentsTab({ refreshToken = 0 }: { refreshToken?: number }) {
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [methodFilter, setMethodFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [receipt, setReceipt] = useState<Payment | null>(null);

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

  const { data, loading, error } = useAsync(fetcher);
  const payments = data?.payments ?? [];
  const pagination = data?.pagination ?? { page: 1, limit: 25, total: 0, totalPages: 1 };
  const hasFilters = Boolean(appliedSearch || methodFilter !== 'ALL' || statusFilter !== 'ALL');

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAppliedSearch(searchInput.trim());
    setPage(1);
  }

  return (
    <div className="space-y-4">
      <Card className="bg-white p-3">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
          <form onSubmit={handleSearchSubmit} className="flex flex-1 gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search receipt number or reference…"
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

      <ErrorAlert message={error} />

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
                  <TableRow key={p._id} className={p.status === 'NEEDS_REVIEW' ? 'bg-orange-50/40' : undefined}>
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
                      <div>{formatKes(p.amount)}</div>
                      {typeof p.excessAmount === 'number' && p.excessAmount > 0 && (
                        <div className="text-[11px] font-medium text-orange-700">
                          Excess: {formatKes(p.excessAmount)}
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge className={STATUS_BADGE[p.status]}>
                        {p.status === 'NEEDS_REVIEW' && <AlertTriangle className="size-3" />}
                        {PAYMENT_STATUS_LABELS[p.status]}
                      </Badge>
                      {p.reviewReason && (
                        <p className="mt-1 max-w-56 text-[11px] leading-snug text-orange-800">
                          {p.reviewReason}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="outline" size="sm" className="h-8 gap-1" onClick={() => setReceipt(p)}>
                        <Printer className="size-3.5" /> Receipt
                      </Button>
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
    </div>
  );
}
