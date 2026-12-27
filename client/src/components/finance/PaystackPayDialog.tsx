'use client';

import { useState } from 'react';
import { CreditCard, ExternalLink, Loader2 } from 'lucide-react';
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
import { ErrorAlert, FieldError } from '@/components/academics/shared';
import { financeApi, getErrorMessage } from '@/lib/api';
import { formatKes } from '@/lib/format';
import { useAuthStore } from '@/store/authStore';
import type { Invoice } from '@/types';

export function PaystackPayDialog({
  open,
  onOpenChange,
  invoice,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoice: Invoice | null;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open && invoice && (
          <PaystackPayForm invoice={invoice} onClose={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PaystackPayForm({ invoice, onClose }: { invoice: Invoice; onClose: () => void }) {
  const userEmail = useAuthStore((s) => s.user?.email ?? '');
  const [amount, setAmount] = useState(String(invoice.balance));
  const [email, setEmail] = useState(userEmail);
  const [errors, setErrors] = useState<{ amount?: string; email?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const studentName = invoice.studentId
    ? [invoice.studentId.firstName, invoice.studentId.middleName, invoice.studentId.lastName]
        .filter(Boolean)
        .join(' ')
    : 'Learner';

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);

    const next: typeof errors = {};
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) next.amount = 'Enter a valid KES amount';
    else if (num > invoice.balance) {
      next.amount = `Amount cannot exceed remaining balance (${formatKes(invoice.balance)})`;
    }
    if (!email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      next.email = 'Enter a valid receipt email address';
    }
    setErrors(next);
    if (Object.keys(next).length) return;

    setLoading(true);
    try {
      const res = await financeApi.initializePaystack({
        invoiceId: invoice._id,
        amount: num,
        email: email.trim().toLowerCase(),
      });
      // Redirect browser to external Paystack hosted checkout.
      window.location.href = res.authorizationUrl;
    } catch (err) {
      setServerError(getErrorMessage(err));
      setLoading(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-lg">
          <CreditCard className="size-5 text-primary" /> Pay via Paystack
        </DialogTitle>
        <DialogDescription>
          Pay securely using <strong>M-Pesa</strong>, <strong>Card</strong>, or <strong>Bank</strong>.
        </DialogDescription>
      </DialogHeader>

      <div className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm">
        <div className="flex items-center justify-between">
          <span className="text-slate-600">Learner</span>
          <span className="font-medium text-slate-900">{studentName}</span>
        </div>
        <div className="flex items-center justify-between">
          <span className="text-slate-600">Invoice</span>
          <span className="font-mono text-xs text-slate-800">
            {invoice.invoiceNumber} · {invoice.termName}
          </span>
        </div>
        <div className="flex items-center justify-between border-t border-slate-200 pt-1.5">
          <span className="text-slate-600">Balance due</span>
          <span className="font-semibold text-red-600">{formatKes(invoice.balance)}</span>
        </div>
      </div>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <ErrorAlert message={serverError} />

        <div className="space-y-1.5">
          <Label htmlFor="ps-amount">Amount to pay (KES)</Label>
          <Input
            id="ps-amount"
            type="number"
            inputMode="decimal"
            min={1}
            max={invoice.balance}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="h-10 text-base font-semibold"
          />
          <FieldError message={errors.amount} />
          <p className="text-xs text-slate-500">You can pay the full balance or a partial installment.</p>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ps-email">Receipt email</Label>
          <Input
            id="ps-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="h-10"
          />
          <FieldError message={errors.email} />
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button type="submit" disabled={loading} className="font-semibold">
            {loading ? <Loader2 className="size-4 animate-spin" /> : <ExternalLink className="size-4" />}
            {loading ? 'Redirecting…' : `Proceed to Checkout`}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
