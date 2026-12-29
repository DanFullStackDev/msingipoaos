'use client';

import { useCallback, useMemo, useState } from 'react';
import { AlertTriangle, Banknote, Loader2, Sparkles } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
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
import { StudentSearchPicker } from '@/components/students/StudentSearchPicker';
import { useAsync } from '@/hooks/useAsync';
import { financeApi, getErrorMessage } from '@/lib/api';
import { formatDate, formatKes } from '@/lib/format';
import { parseMpesaSms, type ParsedMpesaSms } from '@/lib/mpesaParser';
import {
  MANUAL_PAYMENT_METHODS,
  PAYMENT_METHOD_LABELS,
  type Invoice,
  type ManualPaymentMethod,
  type Payment,
  type Student,
} from '@/types';

export function QuickRecordPaymentDialog({
  open,
  onOpenChange,
  onRecorded,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRecorded: (payment: Payment, message: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        {open && (
          <QuickRecordPaymentForm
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

function QuickRecordPaymentForm({
  onClose,
  onRecorded,
}: {
  onClose: () => void;
  onRecorded: (payment: Payment, message: string) => void;
}) {
  const [student, setStudent] = useState<Student | null>(null);
  const [selectedInvoiceId, setSelectedInvoiceId] = useState('');
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<string>('MPESA_MANUAL');
  const [reference, setReference] = useState('');
  const [paidAt, setPaidAt] = useState(() => getTodayEat());
  const [notes, setNotes] = useState('');
  const [smsText, setSmsText] = useState('');
  const [parsedSms, setParsedSms] = useState<ParsedMpesaSms | null>(null);
  const [errors, setErrors] = useState<{ student?: string; invoice?: string; amount?: string; reference?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const studentId = student?._id ?? '';
  const invFetcher = useCallback(async () => {
    const res = await financeApi.listInvoices({ studentId, limit: 50 });
    return res.invoices.filter((i) => (i.status === 'UNPAID' || i.status === 'PARTIAL') && i.balance > 0);
  }, [studentId]);

  const { data: openInvoicesData, loading: loadingInvoices, error: invoicesError } = useAsync(
    invFetcher,
    Boolean(studentId),
  );

  const openInvoices = useMemo<Invoice[]>(
    () => (studentId ? openInvoicesData ?? [] : []),
    [studentId, openInvoicesData],
  );

  const activeInvoice = useMemo(() => {
    if (openInvoices.length === 0) return null;
    if (selectedInvoiceId) {
      const found = openInvoices.find((i) => i._id === selectedInvoiceId);
      if (found) return found;
    }
    return openInvoices[0];
  }, [openInvoices, selectedInvoiceId]);

  function handleSelectStudent(next: Student | null) {
    setStudent(next);
    setSelectedInvoiceId('');
    setAmount('');
    setErrors((prev) => ({ ...prev, student: undefined, invoice: undefined }));
  }

  function handleSelectInvoice(invId: string) {
    setSelectedInvoiceId(invId);
    const inv = openInvoices.find((i) => i._id === invId);
    if (inv && !amount) setAmount(String(inv.balance));
  }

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

  const effectiveAmountStr = amount || (activeInvoice ? String(activeInvoice.balance) : '');
  const numericAmount = Number(effectiveAmountStr);
  const exceedsBalance = Boolean(
    activeInvoice && Number.isFinite(numericAmount) && numericAmount > activeInvoice.balance,
  );

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);

    const next: typeof errors = {};
    if (!student) next.student = 'Search and select a learner first';
    if (!activeInvoice) next.invoice = 'Select an unpaid or partial invoice';
    const num = Number(effectiveAmountStr);
    if (!Number.isFinite(num) || num <= 0) {
      next.amount = 'Enter a positive KES amount';
    } else if (activeInvoice && num > activeInvoice.balance) {
      next.amount = `Amount cannot exceed balance (${formatKes(activeInvoice.balance)})`;
    }
    if (!reference.trim() || reference.trim().length < 2) {
      next.reference = 'Enter a transaction reference or receipt code';
    }
    setErrors(next);
    if (Object.keys(next).length > 0 || !activeInvoice) return;

    setSaving(true);
    try {
      const res = await financeApi.recordManualPayment({
        invoiceId: activeInvoice._id,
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
          <Banknote className="size-5 text-primary" /> Quick Record Payment
        </DialogTitle>
        <DialogDescription>
          Pick a learner, choose an open invoice, paste an M-Pesa SMS if available, and print the receipt immediately.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <ErrorAlert message={serverError ?? invoicesError} />

        {/* 1. Learner Picker */}
        <div className="space-y-1.5">
          <Label htmlFor="qr-student">Learner</Label>
          <StudentSearchPicker
            id="qr-student"
            value={student}
            onSelect={handleSelectStudent}
            placeholder="Search by name, admission number, or UPI…"
          />
          <FieldError message={errors.student} />
        </div>

        {/* 2. Open Invoices */}
        {student && (
          <div className="space-y-1.5">
            <Label htmlFor="qr-invoice">Open Invoice</Label>
            {loadingInvoices ? (
              <div className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2.5 text-xs text-slate-500">
                <Loader2 className="size-3.5 animate-spin" /> Loading unpaid invoices…
              </div>
            ) : openInvoices.length === 0 ? (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs text-emerald-800">
                No unpaid or partial invoices found for this learner.
              </div>
            ) : (
              <>
                <SimpleSelect
                  id="qr-invoice"
                  value={activeInvoice?._id ?? ''}
                  onValueChange={handleSelectInvoice}
                  options={openInvoices.map((inv) => ({
                    value: inv._id,
                    label: `${inv.category === 'EXTRA_FEE' && inv.title ? inv.title : `${inv.termName} Fee`} · ${inv.invoiceNumber} — Bal: ${formatKes(inv.balance)}`,
                  }))}
                />
                {activeInvoice && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                    <span className="flex items-center gap-1.5 text-slate-600">
                      <Badge variant="secondary" className="text-[10px]">
                        {activeInvoice.category === 'EXTRA_FEE' ? 'Extra Fee' : 'Term Fee'}
                      </Badge>
                      <span>{activeInvoice.termName}</span>
                    </span>
                    <span className="font-semibold text-red-600">
                      Balance: {formatKes(activeInvoice.balance)}
                    </span>
                  </div>
                )}
              </>
            )}
            <FieldError message={errors.invoice} />
          </div>
        )}

        {/* 3. Paste M-Pesa SMS */}
        <div className="space-y-2 rounded-lg border border-emerald-200 bg-emerald-50/40 p-3">
          <Label htmlFor="qr-sms" className="flex items-center gap-1.5 text-xs font-semibold text-emerald-900">
            <Sparkles className="size-3.5 text-emerald-600" /> Paste M-Pesa SMS to auto-fill (optional)
          </Label>
          <Textarea
            id="qr-sms"
            value={smsText}
            onChange={(e) => handleSmsChange(e.target.value)}
            placeholder="Paste forwarded M-Pesa confirmation SMS here…"
            className="min-h-16 bg-white text-xs"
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

        {exceedsBalance && activeInvoice && (
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">
            <AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-amber-600" />
            <span>
              Entered amount ({formatKes(numericAmount)}) exceeds the selected invoice balance of{' '}
              <strong>{formatKes(activeInvoice.balance)}</strong>.
            </span>
          </div>
        )}

        {/* 4. Payment Fields */}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="qr-amount">Amount (KES)</Label>
            <Input
              id="qr-amount"
              type="number"
              inputMode="decimal"
              min={1}
              value={effectiveAmountStr}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="e.g. 15000"
              className="h-10"
            />
            <FieldError message={errors.amount} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="qr-method">Payment method</Label>
            <SimpleSelect
              id="qr-method"
              value={method}
              onValueChange={setMethod}
              options={MANUAL_PAYMENT_METHODS.map((m) => ({ value: m, label: PAYMENT_METHOD_LABELS[m] }))}
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="qr-ref">Reference / Slip Code</Label>
            <Input
              id="qr-ref"
              value={reference}
              onChange={(e) => setReference(e.target.value.toUpperCase())}
              placeholder="e.g. UA94K7L2M1"
              className="h-10 font-mono uppercase"
            />
            <FieldError message={errors.reference} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="qr-date">Payment Date</Label>
            <Input
              id="qr-date"
              type="date"
              value={paidAt}
              onChange={(e) => setPaidAt(e.target.value)}
              className="h-10"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="qr-notes">Notes (optional)</Label>
          <Textarea
            id="qr-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Optional sender/bursar note…"
            className="min-h-14 text-sm"
          />
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving || !activeInvoice} className="font-semibold">
            {saving && <Loader2 className="size-4 animate-spin" />}
            {saving ? 'Recording…' : 'Save & Print Receipt'}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
