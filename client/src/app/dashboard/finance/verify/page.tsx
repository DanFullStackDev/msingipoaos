'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, ArrowLeft, CheckCircle2, Clock, Loader2, Printer, XCircle } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { ReceiptDialog } from '@/components/finance/ReceiptDialog';
import { useAsync } from '@/hooks/useAsync';
import { financeApi } from '@/lib/api';
import { formatDateTime, formatKes } from '@/lib/format';
import { useAuthStore } from '@/store/authStore';
import { FINANCE_ACCESS_ROLES, PAYMENT_METHOD_LABELS, PAYMENT_STATUS_LABELS } from '@/types';

function VerifyPaymentContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const reference = searchParams.get('reference') ?? searchParams.get('trxref') ?? '';
  const token = useAuthStore((s) => s.token);
  const role = useAuthStore((s) => s.user?.role);
  const hasHydrated = useAuthStore((s) => s.hasHydrated);
  const [receiptOpen, setReceiptOpen] = useState(false);

  const hasAccess = Boolean(role && FINANCE_ACCESS_ROLES.includes(role));

  useEffect(() => {
    if (hasHydrated && role && !hasAccess) {
      router.replace('/dashboard');
    }
  }, [hasHydrated, role, hasAccess, router]);

  const canVerify = Boolean(hasHydrated && token && hasAccess && reference);
  const fetcher = useCallback(() => financeApi.verifyPaystack(reference), [reference]);
  const { data, loading, error } = useAsync(fetcher, canVerify);

  if (role && !hasAccess) return null;

  if (!reference) {
    return (
      <div className="mx-auto max-w-lg py-10">
        <Card className="items-center gap-4 bg-white p-8 text-center">
          <XCircle className="size-12 text-red-500" />
          <div className="space-y-1">
            <h2 className="text-xl font-semibold text-slate-900">Missing payment reference</h2>
            <p className="text-sm text-slate-500">
              No Paystack transaction reference was found in the URL.
            </p>
          </div>
          <Button nativeButton={false} render={<Link href="/dashboard/finance" />}>
            <ArrowLeft className="size-4" /> Back to Finance
          </Button>
        </Card>
      </div>
    );
  }

  if (!canVerify || (loading && !data && !error)) {
    return (
      <div className="mx-auto max-w-lg py-16">
        <Card className="items-center gap-3 bg-white p-10 text-center">
          <Loader2 className="size-10 animate-spin text-primary" />
          <h2 className="text-lg font-semibold text-slate-900">Verifying your payment…</h2>
          <p className="font-mono text-xs text-slate-500">{reference}</p>
        </Card>
      </div>
    );
  }

  if (error || !data?.data?.payment) {
    return (
      <div className="mx-auto max-w-lg py-10">
        <Card className="items-center gap-4 bg-white p-8 text-center">
          <XCircle className="size-12 text-red-500" />
          <div className="space-y-1">
            <h2 className="text-xl font-semibold text-slate-900">Verification failed</h2>
            <p className="text-sm text-slate-600">{error ?? 'Could not locate this payment.'}</p>
            <p className="font-mono text-xs text-slate-400">Ref: {reference}</p>
          </div>
          <Button nativeButton={false} render={<Link href="/dashboard/finance" />}>
            <ArrowLeft className="size-4" /> Back to Finance
          </Button>
        </Card>
      </div>
    );
  }

  const { payment, invoice } = data.data;
  const studentName = payment.studentId
    ? [payment.studentId.firstName, payment.studentId.middleName, payment.studentId.lastName]
        .filter(Boolean)
        .join(' ')
    : 'Learner';

  const isSuccess = payment.status === 'SUCCESS';
  const isNeedsReview = payment.status === 'NEEDS_REVIEW';
  const isPending = payment.status === 'PENDING';

  return (
    <div className="mx-auto max-w-xl py-8">
      <Card className="overflow-hidden bg-white p-0">
        <div
          className={`flex flex-col items-center gap-3 px-6 py-8 text-center ${
            isSuccess
              ? 'bg-emerald-50'
              : isNeedsReview
                ? 'bg-orange-50'
                : isPending
                  ? 'bg-amber-50'
                  : 'bg-red-50'
          }`}
        >
          {isSuccess ? (
            <CheckCircle2 className="size-12 text-emerald-600" />
          ) : isNeedsReview ? (
            <AlertTriangle className="size-12 text-orange-600" />
          ) : isPending ? (
            <Clock className="size-12 text-amber-600" />
          ) : (
            <XCircle className="size-12 text-red-600" />
          )}
          <div className="space-y-1">
            <h2 className="text-2xl font-bold text-slate-900">
              {isSuccess
                ? 'Payment Successful'
                : isNeedsReview
                  ? 'Payment Received — Pending Bursar Review'
                  : isPending
                    ? 'Payment Pending'
                    : 'Payment Failed'}
            </h2>
            <p className="text-sm text-slate-600">{data.message}</p>
          </div>
          <Badge
            className={
              isSuccess
                ? 'bg-emerald-600 text-white'
                : isNeedsReview
                  ? 'bg-orange-600 text-white'
                  : isPending
                    ? 'bg-amber-500 text-white'
                    : 'bg-red-600 text-white'
            }
          >
            {PAYMENT_STATUS_LABELS[payment.status]}
          </Badge>
        </div>

        <CardContent className="space-y-5 p-6">
          {payment.reviewReason && (
            <div className="flex items-start gap-2 rounded-lg border border-orange-200 bg-orange-50 p-3 text-sm text-orange-900">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-orange-600" />
              <div className="space-y-0.5">
                <p className="font-semibold">Reconciliation Note</p>
                <p className="text-xs">{payment.reviewReason}</p>
              </div>
            </div>
          )}
          <dl className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-slate-500">Receipt Number</dt>
              <dd className="font-mono font-semibold text-slate-900">{payment.receiptNumber}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Amount</dt>
              <dd className="font-bold text-emerald-700">{formatKes(payment.amount)}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Learner</dt>
              <dd className="font-medium text-slate-900">{studentName}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Method</dt>
              <dd className="font-medium text-slate-900">{PAYMENT_METHOD_LABELS[payment.method]}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Reference</dt>
              <dd className="break-all font-mono text-xs text-slate-700">{payment.reference}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">Date</dt>
              <dd className="text-slate-700">{formatDateTime(payment.paidAt ?? payment.createdAt)}</dd>
            </div>
            {invoice && (
              <>
                <div>
                  <dt className="text-xs text-slate-500">Invoice</dt>
                  <dd className="font-mono text-xs font-medium text-slate-900">
                    {invoice.invoiceNumber} ({invoice.termName})
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Updated Balance</dt>
                  <dd className={`font-bold ${invoice.balance > 0 ? 'text-red-600' : 'text-emerald-700'}`}>
                    {formatKes(invoice.balance)}
                  </dd>
                </div>
              </>
            )}
          </dl>

          <div className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-4">
            <Button variant="outline" nativeButton={false} render={<Link href="/dashboard/finance" />}>
              <ArrowLeft className="size-4" /> Back to Finance
            </Button>
            {(isSuccess || isNeedsReview) && (
              <Button onClick={() => setReceiptOpen(true)} className="font-semibold">
                <Printer className="size-4" /> View / Print Receipt
              </Button>
            )}
          </div>
        </CardContent>
      </Card>

      <ReceiptDialog open={receiptOpen} onOpenChange={setReceiptOpen} payment={payment} />
    </div>
  );
}

export default function VerifyPaymentPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500">
          <Loader2 className="size-4 animate-spin" /> Loading payment verification…
        </div>
      }
    >
      <VerifyPaymentContent />
    </Suspense>
  );
}
