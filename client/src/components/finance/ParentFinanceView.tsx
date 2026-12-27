'use client';

import { useCallback, useState } from 'react';
import { CreditCard, Loader2, Printer, ReceiptText, Wallet } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ErrorAlert } from '@/components/academics/shared';
import { useAsync } from '@/hooks/useAsync';
import { financeApi } from '@/lib/api';
import { formatDateTime, formatKes } from '@/lib/format';
import {
  INVOICE_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  type Invoice,
  type InvoiceStatus,
  type Payment,
  type PaymentStatus,
} from '@/types';
import { PaystackPayDialog } from './PaystackPayDialog';
import { ReceiptDialog } from './ReceiptDialog';

const INVOICE_BADGE: Record<InvoiceStatus, string> = {
  PAID: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  PARTIAL: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  UNPAID: 'bg-red-50 text-red-700 ring-1 ring-red-200',
  VOID: 'bg-slate-100 text-slate-600 ring-1 ring-slate-200',
};

const PAYMENT_BADGE: Record<PaymentStatus, string> = {
  SUCCESS: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  PENDING: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  NEEDS_REVIEW: 'bg-orange-50 text-orange-800 ring-1 ring-orange-300',
  FAILED: 'bg-red-50 text-red-700 ring-1 ring-red-200',
};

export function ParentFinanceView() {
  const fetcher = useCallback(async () => {
    const [invRes, payRes] = await Promise.all([
      financeApi.listInvoices({ limit: 50 }),
      financeApi.listPayments({ limit: 50 }),
    ]);
    return { invoices: invRes.invoices, summary: invRes.summary, payments: payRes.payments };
  }, []);

  const { data, loading, error } = useAsync(fetcher);
  const [payInvoice, setPayInvoice] = useState<Invoice | null>(null);
  const [receipt, setReceipt] = useState<Payment | null>(null);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500">
        <Loader2 className="size-4 animate-spin" /> Loading fee statements…
      </div>
    );
  }

  const invoices = data?.invoices ?? [];
  const payments = data?.payments ?? [];
  const summary = data?.summary ?? { totalBilled: 0, totalCollected: 0, totalBalance: 0, collectionRate: 0 };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Fee Statements &amp; Payments</h2>
        <p className="mt-1 text-sm text-slate-500">
          View your children’s term invoices, payment receipts, and pay securely via M-Pesa or Card.
        </p>
      </div>

      <ErrorAlert message={error} />

      {/* Parent KPI Summary */}
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="bg-white">
          <CardContent className="space-y-1 pt-5">
            <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">Total Billed</p>
            <p className="text-2xl font-bold text-slate-900">{formatKes(summary.totalBilled)}</p>
          </CardContent>
        </Card>
        <Card className="bg-white">
          <CardContent className="space-y-1 pt-5">
            <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">Total Paid</p>
            <p className="text-2xl font-bold text-emerald-700">{formatKes(summary.totalCollected)}</p>
          </CardContent>
        </Card>
        <Card className="bg-white">
          <CardContent className="space-y-1 pt-5">
            <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">Balance Due</p>
            <p className={`text-2xl font-bold ${summary.totalBalance > 0 ? 'text-red-600' : 'text-emerald-700'}`}>
              {formatKes(summary.totalBalance)}
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Invoices */}
      <div className="space-y-3">
        <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
          <Wallet className="size-4 text-primary" /> Children’s Term Invoices
        </h3>

        {invoices.length === 0 ? (
          <Card className="items-center gap-2 bg-white py-12 text-center">
            <ReceiptText className="size-8 text-slate-300" />
            <p className="font-medium text-slate-900">No invoices yet</p>
            <p className="text-sm text-slate-500">Invoices issued by the school will appear here.</p>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {invoices.map((inv) => {
              const s = inv.studentId;
              const studentName = s
                ? [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ')
                : 'Learner';
              const canPay = (inv.status === 'UNPAID' || inv.status === 'PARTIAL') && inv.balance > 0;

              return (
                <Card key={inv._id} className="flex flex-col gap-3 bg-white p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-semibold text-slate-900">{studentName}</h4>
                      <p className="text-xs text-slate-500">
                        <span className="font-mono">{s?.admissionNumber}</span>
                        {s?.currentGradeId?.name ? ` · ${s.currentGradeId.name}` : ''}
                        {s?.currentStreamId?.name ? ` ${s.currentStreamId.name}` : ''}
                      </p>
                    </div>
                    <Badge className={INVOICE_BADGE[inv.status]}>
                      {INVOICE_STATUS_LABELS[inv.status]}
                    </Badge>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
                    <span className="font-mono">{inv.invoiceNumber}</span>
                    <span>
                      {inv.academicYearId?.name ? `${inv.academicYearId.name} · ` : ''}
                      {inv.termName}
                    </span>
                  </div>

                  {inv.items.length > 0 && (
                    <ul className="divide-y divide-slate-100 rounded-md border border-slate-100 bg-slate-50/60 text-xs">
                      {inv.items.map((it, idx) => (
                        <li key={`${it.name}-${idx}`} className="flex items-center justify-between px-3 py-1.5">
                          <span className="text-slate-700">{it.name}</span>
                          <span className="font-medium text-slate-900">{formatKes(it.amount)}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="grid grid-cols-3 gap-2 border-t border-slate-100 pt-2.5 text-xs">
                    <div>
                      <p className="text-slate-500">Total</p>
                      <p className="font-semibold text-slate-900">{formatKes(inv.totalAmount)}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">Paid</p>
                      <p className="font-semibold text-emerald-700">{formatKes(inv.amountPaid)}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-slate-500">Balance</p>
                      <p className={`font-bold ${inv.balance > 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                        {formatKes(inv.balance)}
                      </p>
                    </div>
                  </div>

                  {canPay && (
                    <Button
                      className="mt-auto h-11 w-full font-semibold"
                      onClick={() => setPayInvoice(inv)}
                    >
                      <CreditCard className="size-4" /> Pay Fees Now (M-Pesa / Card)
                    </Button>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Payment History */}
      <div className="space-y-3">
        <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
          <ReceiptText className="size-4 text-primary" /> Payment History &amp; Receipts
        </h3>

        <Card className="overflow-hidden bg-white p-0">
          {payments.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">No payments recorded yet.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Receipt</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead>Learner</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Receipt</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {payments.map((p) => (
                  <TableRow key={p._id}>
                    <TableCell className="font-mono text-xs">{p.receiptNumber}</TableCell>
                    <TableCell className="text-xs text-slate-600">
                      {formatDateTime(p.paidAt ?? p.createdAt)}
                    </TableCell>
                    <TableCell className="font-medium text-slate-900">
                      {p.studentId ? `${p.studentId.firstName} ${p.studentId.lastName}` : '—'}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{PAYMENT_METHOD_LABELS[p.method]}</Badge>
                    </TableCell>
                    <TableCell className="text-right font-semibold text-slate-900">
                      {formatKes(p.amount)}
                    </TableCell>
                    <TableCell>
                      <Badge className={PAYMENT_BADGE[p.status]}>{PAYMENT_STATUS_LABELS[p.status]}</Badge>
                      {p.reviewReason && (
                        <p className="mt-1 max-w-48 text-[11px] leading-snug text-orange-700">
                          {p.reviewReason}
                        </p>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="outline" size="sm" className="h-8 gap-1" onClick={() => setReceipt(p)}>
                        <Printer className="size-3.5" /> View
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      </div>

      <PaystackPayDialog
        open={!!payInvoice}
        onOpenChange={(open) => !open && setPayInvoice(null)}
        invoice={payInvoice}
      />

      <ReceiptDialog
        open={!!receipt}
        onOpenChange={(open) => !open && setReceipt(null)}
        payment={receipt}
      />
    </div>
  );
}
