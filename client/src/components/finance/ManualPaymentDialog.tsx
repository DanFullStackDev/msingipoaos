'use client';

import { useState } from 'react';
import { AlertTriangle, Banknote, ChevronDown, ChevronUp, Loader2, Sparkles } from 'lucide-react';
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
import { Textarea } from '@/components/ui/textarea';
import { ErrorAlert, FieldError, SimpleSelect } from '@/components/academics/shared';
import { financeApi, getErrorMessage } from '@/lib/api';
import { formatDate, formatKes } from '@/lib/format';
import { parseMpesaSms, type ParsedMpesaSms } from '@/lib/mpesaParser';
import {
  MANUAL_PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  type Invoice,
  type ManualPaymentMethod,
  type Payment,
} from '@/types';

export function ManualPaymentDialog({
  open,
  onOpenChange,
  invoice,
  onRecorded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  invoice: Invoice | null;
  onRecorded: (payment: Payment, message: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        {open && invoice && (
          <ManualPaymentForm
            invoice={invoice}
            onClose={() => onOpenChange(false)}
            onRecorded={onRecorded}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function getTodayEat(): string {
  return new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
}

function ManualPaymentForm({
  invoice,
  onClose,
  onRecorded,
}: {
  invoice: Invoice;
  onClose: () => void;
  onRecorded: (payment: Payment, message: string) => void;
}) {
  const [amount, setAmount] = useState(String(invoice.balance));
  const [method, setMethod] = useState<string>('MPESA_MANUAL');
  const [reference, setReference] = useState('');
  const [paidAt, setPaidAt] = useState(() => getTodayEat());
  const [notes, setNotes] = useState('');
  const [smsOpen, setSmsOpen] = useState(false);
  const [smsText, setSmsText] = useState('');
  const [parsedSms, setParsedSms] = useState<ParsedMpesaSms | null>(null);
  const [errors, setErrors] = useState<{ amount?: string; reference?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const studentName = invoice.studentId
    ? [invoice.studentId.firstName, invoice.studentId.middleName, invoice.studentId.lastName]
        .filter(Boolean)
        .join(' ')
    : 'Learner';

  function applyParsed(parsed: ParsedMpesaSms) {
    setMethod('MPESA_MANUAL');
    if (parsed.reference) setReference(parsed.reference);
    if (parsed.amount !== undefined) setAmount(String(parsed.amount));
    if (parsed.paidAt) setPaidAt(parsed.paidAt);
    if (parsed.senderNote) setNotes((curr) => curr.trim() || parsed.senderNote!);
    setErrors({});
  }

  function handleSmsChange(next: string) {
    setSmsText(next);
    const parsed = parseMpesaSms(next);
    setParsedSms(parsed);
    if (parsed && (parsed.reference || parsed.amount)) {
      applyParsed(parsed);
    }
  }

  const numericAmount = Number(amount);
  const exceedsBalance = Number.isFinite(numericAmount) && numericAmount > invoice.balance;

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);

    const next: typeof errors = {};
    const num = Number(amount);
    if (!Number.isFinite(num) || num <= 0) {
      next.amount = 'Enter a positive KES amount';
    } else if (num > invoice.balance) {
      next.amount = `Amount cannot exceed remaining balance (${formatKes(invoice.balance)})`;
    }
    if (!reference.trim() || reference.trim().length < 2) {
      next.reference = 'Enter a transaction reference or receipt code';
    }
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    try {
      const res = await financeApi.recordManualPayment({
        invoiceId: invoice._id,
        amount: num,
        method: method as ManualPaymentMethod,
        reference: reference.trim(),
        paidAt: paidAt ? `${paidAt}T12:00:00+03:00` : undefined,
        notes: notes.trim() || undefined,
      });
      onRecorded(res.data.payment, res.message);
      onClose();
    } catch (err) {
      setServerError(getErrorMessage(err));
      setSaving(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-lg">
          <Banknote className="size-5 text-primary" /> Record Manual Payment
        </DialogTitle>
        <DialogDescription>
          {studentName} — <span className="font-mono">{invoice.invoiceNumber}</span> ({invoice.termName})
          {invoice.category === 'EXTRA_FEE' && invoice.title ? (
            <span className="mt-1 block font-medium text-slate-700">Extra Fee: {invoice.title}</span>
          ) : null}
        </DialogDescription>
      </DialogHeader>

      <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm">
        <span className="text-slate-600">Outstanding balance</span>
        <span className="font-semibold text-red-600">{formatKes(invoice.balance)}</span>
      </div>

      {/* Paste M-Pesa SMS Auto-Fill */}
      <div className="overflow-hidden rounded-lg border border-emerald-200 bg-emerald-50/40">
        <button
          type="button"
          onClick={() => setSmsOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-semibold text-emerald-900 hover:bg-emerald-50"
        >
          <span className="flex items-center gap-1.5">
            <Sparkles className="size-3.5 text-emerald-600" /> Paste M-Pesa SMS to auto-fill
          </span>
          {smsOpen ? <ChevronUp className="size-3.5" /> : <ChevronDown className="size-3.5" />}
        </button>
        {smsOpen && (
          <div className="space-y-2 border-t border-emerald-200/70 p-3">
            <Textarea
              value={smsText}
              onChange={(e) => handleSmsChange(e.target.value)}
              placeholder="Paste the Safaricom M-Pesa confirmation SMS here (e.g. UA94K7L2M1 Confirmed. Ksh15,000.00 sent to...)"
              className="min-h-18 bg-white text-xs"
            />
            {parsedSms && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-200 bg-white px-2.5 py-1.5 text-[11px] text-emerald-900">
                <span>
                  <strong>Detected:</strong>{' '}
                  {[
                    parsedSms.reference,
                    parsedSms.amount !== undefined ? formatKes(parsedSms.amount) : null,
                    parsedSms.paidAt ? formatDate(`${parsedSms.paidAt}T00:00:00Z`) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-6 border-emerald-300 px-2 text-[11px] text-emerald-800 hover:bg-emerald-50"
                  onClick={() => applyParsed(parsedSms)}
                >
                  Apply
                </Button>
              </div>
            )}
          </div>
        )}
      </div>

      {exceedsBalance && (
        <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
          <span>
            Entered amount ({formatKes(numericAmount)}) exceeds this invoice’s remaining balance of{' '}
            <strong>{formatKes(invoice.balance)}</strong>. Adjust the amount to match this invoice before saving.
          </span>
        </div>
      )}

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <ErrorAlert message={serverError} />

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="mp-amount">Amount (KES)</Label>
            <Input
              id="mp-amount"
              type="number"
              inputMode="decimal"
              min={1}
              max={invoice.balance}
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="h-10"
            />
            <FieldError message={errors.amount} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mp-method">Payment method</Label>
            <SimpleSelect
              id="mp-method"
              value={method}
              onValueChange={setMethod}
              options={MANUAL_PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m] }))}
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="mp-ref">Reference / Slip Code</Label>
            <Input
              id="mp-ref"
              value={reference}
              onChange={(e) => setReference(e.target.value.toUpperCase())}
              placeholder="e.g. TJK82AB9CD or CHQ-00123"
              className="h-10 font-mono uppercase"
            />
            <FieldError message={errors.reference} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="mp-date">Payment Date</Label>
            <Input
              id="mp-date"
              type="date"
              value={paidAt}
              onChange={(e) => setPaidAt(e.target.value)}
              className="h-10"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="mp-notes">Notes (optional)</Label>
          <Textarea
            id="mp-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional bursar note…"
            className="min-h-16 text-sm"
          />
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            {saving ? 'Recording…' : 'Record Payment'}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
