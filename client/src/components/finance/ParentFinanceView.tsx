'use client';

import { useCallback, useMemo, useState } from 'react';
import {
  Building2,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  CreditCard,
  FileText,
  Loader2,
  Mail,
  MessageCircle,
  Phone,
  Printer,
  ReceiptText,
  Smartphone,
  Wallet,
} from 'lucide-react';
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
import { formatDate, formatDateTime, formatKes } from '@/lib/format';
import {
  INVOICE_STATUS_LABELS,
  PAYMENT_ACCOUNT_TYPE_LABELS,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_LABELS,
  type FinanceSettings,
  type Invoice,
  type InvoiceStatus,
  type Payment,
  type PaymentStatus,
} from '@/types';
import { LearnerStatementDialog } from './LearnerStatementDialog';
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
  REVERSED: 'bg-slate-100 text-slate-600 ring-1 ring-slate-300',
};

const DEFAULT_SETTINGS: FinanceSettings = {
  onlinePaymentsEnabled: false,
  paymentAccounts: [],
  confirmationContact: {
    officeName: 'Accounts / Bursar Office',
    instructions:
      "After paying via M-Pesa or Bank, forward the confirmation SMS or deposit slip to our Accounts Office with your child's name and Admission Number. Your balance will be updated within 24 hours.",
  },
};

export function ParentFinanceView() {
  const fetcher = useCallback(() => financeApi.getParentPortal(), []);

  const { data, loading, error } = useAsync(fetcher);
  const [selectedChildId, setSelectedChildId] = useState<string>('');
  const [accountsExpandedMobile, setAccountsExpandedMobile] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [payInvoice, setPayInvoice] = useState<Invoice | null>(null);
  const [receipt, setReceipt] = useState<Payment | null>(null);
  const [statementStudentId, setStatementStudentId] = useState<string | null>(null);

  const settings = data?.settings ?? DEFAULT_SETTINGS;
  const onlinePaymentsEnabled = Boolean(settings.onlinePaymentsEnabled);
  const activeAccounts = useMemo(
    () => (settings.paymentAccounts ?? []).filter((a) => a.isActive !== false),
    [settings.paymentAccounts],
  );
  const contact = settings.confirmationContact ?? DEFAULT_SETTINGS.confirmationContact;

  const children = useMemo(
    () =>
      (data?.children ?? []).map((c) => ({
        _id: c._id,
        fullName: [c.firstName, c.middleName, c.lastName].filter(Boolean).join(' '),
        firstName: c.firstName,
        admissionNumber: c.admissionNumber,
        gradeLabel: [c.currentGradeId?.name, c.currentStreamId?.name].filter(Boolean).join(' '),
      })),
    [data?.children],
  );

  const effectiveChildId = useMemo(() => {
    if (selectedChildId && (selectedChildId === 'ALL' || children.some((c) => c._id === selectedChildId))) {
      return selectedChildId;
    }
    return children.length === 1 ? children[0]._id : children.length > 1 ? 'ALL' : '';
  }, [selectedChildId, children]);

  const activeChild = useMemo(
    () => (effectiveChildId && effectiveChildId !== 'ALL' ? children.find((c) => c._id === effectiveChildId) ?? null : null),
    [effectiveChildId, children],
  );

  const visibleInvoices = useMemo(() => {
    const all = data?.invoices ?? [];
    if (!effectiveChildId || effectiveChildId === 'ALL') return all;
    return all.filter((inv) => inv.studentId?._id === effectiveChildId);
  }, [data?.invoices, effectiveChildId]);

  const visiblePayments = useMemo(() => {
    const all = data?.payments ?? [];
    if (!effectiveChildId || effectiveChildId === 'ALL') return all;
    return all.filter((p) => p.studentId?._id === effectiveChildId);
  }, [data?.payments, effectiveChildId]);

  const termInvoices = useMemo(
    () => visibleInvoices.filter((inv) => inv.category !== 'EXTRA_FEE'),
    [visibleInvoices],
  );
  const extraInvoices = useMemo(
    () => visibleInvoices.filter((inv) => inv.category === 'EXTRA_FEE'),
    [visibleInvoices],
  );

  const summary = useMemo(() => {
    let totalBilled = 0;
    let totalCollected = 0;
    let totalBalance = 0;
    let mandatoryBalance = 0;
    let optionalBalance = 0;
    let hasOptionalFees = false;

    for (const inv of visibleInvoices) {
      if (inv.status === 'VOID') continue;
      totalBilled += inv.totalAmount;
      totalCollected += inv.amountPaid;
      totalBalance += inv.balance;
      if (inv.isOptional) {
        hasOptionalFees = true;
        optionalBalance += inv.balance;
      } else {
        mandatoryBalance += inv.balance;
      }
    }

    return {
      totalBilled: Math.round(totalBilled * 100) / 100,
      totalCollected: Math.round(totalCollected * 100) / 100,
      totalBalance: Math.round(totalBalance * 100) / 100,
      mandatoryBalance: Math.round(mandatoryBalance * 100) / 100,
      optionalBalance: Math.round(optionalBalance * 100) / 100,
      hasOptionalFees,
    };
  }, [visibleInvoices]);

  const whatsappUrl = useMemo(() => {
    const raw = contact.whatsapp?.trim();
    if (!raw) return null;
    const digits = raw.replace(/\D/g, '');
    if (!digits) return null;
    const msg = activeChild
      ? `Hello, I am confirming a fee payment for ${activeChild.fullName} (Adm: ${activeChild.admissionNumber}). Here is my M-Pesa/Bank confirmation:`
      : `Hello, I am confirming a school fee payment. Here is my M-Pesa/Bank confirmation:`;
    return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
  }, [contact.whatsapp, activeChild]);

  async function handleCopy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => {
        setCopiedKey((curr) => (curr === key ? null : curr));
      }, 2000);
    } catch {
      // Clipboard API may be unavailable on non-HTTPS origins; silently ignore.
    }
  }

  function renderInvoiceCard(inv: Invoice) {
    const s = inv.studentId;
    const studentName = s
      ? [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ')
      : 'Learner';
    const isExtra = inv.category === 'EXTRA_FEE';
    const canPay =
      onlinePaymentsEnabled && (inv.status === 'UNPAID' || inv.status === 'PARTIAL') && inv.balance > 0;

    return (
      <Card key={inv._id} className="flex flex-col gap-3 bg-white p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="mb-1 flex flex-wrap items-center gap-1.5">
              <Badge
                className={
                  isExtra
                    ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200'
                    : 'bg-slate-100 text-slate-700 ring-1 ring-slate-200'
                }
              >
                {isExtra ? 'Extra Fee' : 'Term Fee'}
              </Badge>
              {inv.isOptional ? (
                <Badge className="bg-amber-50 text-amber-800 ring-1 ring-amber-200">Optional</Badge>
              ) : (
                isExtra && (
                  <Badge className="bg-slate-100 text-slate-600 ring-1 ring-slate-200">Mandatory</Badge>
                )
              )}
            </div>
            <h4 className="font-semibold text-slate-900">
              {isExtra && inv.title ? inv.title : studentName}
            </h4>
            <p className="text-xs text-slate-500">
              {isExtra && inv.title ? `${studentName} · ` : ''}
              <span className="font-mono">{s?.admissionNumber}</span>
              {s?.currentGradeId?.name ? ` · ${s.currentGradeId.name}` : ''}
              {s?.currentStreamId?.name ? ` ${s.currentStreamId.name}` : ''}
            </p>
          </div>
          <Badge className={INVOICE_BADGE[inv.status]}>
            {INVOICE_STATUS_LABELS[inv.status]}
          </Badge>
        </div>

        {isExtra && inv.description && (
          <p className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">{inv.description}</p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
          <span className="font-mono">{inv.invoiceNumber}</span>
          <span className="inline-flex items-center gap-1.5">
            <span>
              {inv.academicYearId?.name ? `${inv.academicYearId.name} · ` : ''}
              {inv.termName}
            </span>
            {inv.dueDate && (
              <span className="inline-flex items-center gap-1 text-slate-500">
                · <Calendar className="size-3" /> Due {formatDate(inv.dueDate)}
              </span>
            )}
          </span>
        </div>

        {inv.items.length > 0 && !isExtra && (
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
            <p className="text-slate-500">Billed</p>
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
  }

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500">
        <Loader2 className="size-4 animate-spin" /> Loading fee portal…
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
            Fee Statements &amp; Payment Guide
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            {onlinePaymentsEnabled
              ? 'Track term fees, extra fees, receipts, school payment accounts, and online checkout.'
              : 'Track your children’s live fee balances, receipts, school payment accounts, and how to confirm payments with the Bursar.'}
          </p>
        </div>

        {activeChild && (
          <Button
            variant="outline"
            className="h-10 self-start bg-white font-medium sm:self-auto"
            onClick={() => setStatementStudentId(activeChild._id)}
          >
            <FileText className="size-4 text-primary" /> View / Print Full Statement
          </Button>
        )}
      </div>

      <ErrorAlert message={error} />

      {/* Sibling / Child Selector */}
      {children.length > 1 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSelectedChildId('ALL')}
            className={`rounded-full px-4 py-2 text-xs font-semibold ring-1 transition-colors ${
              effectiveChildId === 'ALL'
                ? 'bg-[#0F172A] text-white ring-[#0F172A]'
                : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50'
            }`}
          >
            All Children ({children.length})
          </button>
          {children.map((c) => (
            <button
              key={c._id}
              type="button"
              onClick={() => setSelectedChildId(c._id)}
              className={`rounded-full px-4 py-2 text-xs font-semibold ring-1 transition-colors ${
                effectiveChildId === c._id
                  ? 'bg-[#0F172A] text-white ring-[#0F172A]'
                  : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              {c.firstName}
              {c.gradeLabel ? ` · ${c.gradeLabel}` : ''}
            </button>
          ))}
        </div>
      )}

      {/* Quick Statement pills when viewing All Children */}
      {!activeChild && children.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span className="font-medium">Full printable statements:</span>
          {children.map((c) => (
            <Button
              key={c._id}
              variant="outline"
              size="sm"
              className="h-8 gap-1.5 bg-white text-xs"
              onClick={() => setStatementStudentId(c._id)}
            >
              <FileText className="size-3.5 text-primary" /> {c.firstName}
            </Button>
          ))}
        </div>
      )}

      {/* Balance Summary Cards */}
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
            <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
              Outstanding Balance
            </p>
            <p className={`text-2xl font-bold ${summary.totalBalance > 0 ? 'text-red-600' : 'text-emerald-700'}`}>
              {formatKes(summary.totalBalance)}
            </p>
            {summary.hasOptionalFees && (
              <div className="flex flex-wrap gap-x-3 gap-y-0.5 pt-1 text-[11px] text-slate-600">
                <span>
                  Mandatory: <strong className="text-slate-900">{formatKes(summary.mandatoryBalance)}</strong>
                </span>
                <span>
                  Optional: <strong className="text-amber-700">{formatKes(summary.optionalBalance)}</strong>
                </span>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Main Responsive Layout: Invoices + Payment Info Side Column */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Right/Top on mobile: How to Pay + Confirm Payment */}
        <div className="order-1 space-y-4 lg:order-2">
          {/* How & Where to Pay */}
          <Card className="overflow-hidden border-slate-200 bg-white">
            <button
              type="button"
              onClick={() => setAccountsExpandedMobile((v) => !v)}
              className="flex w-full items-center justify-between gap-2 bg-[#0F172A] px-4 py-3 text-left text-white lg:cursor-default"
            >
              <span className="flex items-center gap-2 text-sm font-semibold">
                <Building2 className="size-4 text-emerald-400" /> How &amp; Where to Pay
              </span>
              <span className="flex items-center gap-2 lg:hidden">
                <span className="rounded-full bg-slate-800 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                  {activeAccounts.length > 0
                    ? `${activeAccounts.length} account${activeAccounts.length === 1 ? '' : 's'} · Tap to ${accountsExpandedMobile ? 'hide' : 'view'}`
                    : 'View info'}
                </span>
                {accountsExpandedMobile ? (
                  <ChevronUp className="size-4 text-slate-300" />
                ) : (
                  <ChevronDown className="size-4 text-slate-300" />
                )}
              </span>
            </button>

            <div className={`${accountsExpandedMobile ? 'block' : 'hidden'} space-y-3 p-4 lg:block`}>
              {activeAccounts.length === 0 ? (
                <p className="text-xs text-slate-500">
                  The school has not listed payment accounts yet. Please contact the Accounts Office below before sending fees.
                </p>
              ) : (
                activeAccounts.map((acc, idx) => {
                  const key = acc._id ?? `acc-${idx}`;
                  const isMpesa = acc.type === 'MPESA_PAYBILL' || acc.type === 'MPESA_TILL';
                  return (
                    <div
                      key={key}
                      className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-semibold text-slate-900">
                          {isMpesa ? (
                            <Smartphone className="size-3.5 text-emerald-600" />
                          ) : (
                            <Building2 className="size-3.5 text-slate-600" />
                          )}
                          {acc.label}
                        </span>
                        <Badge variant="secondary" className="text-[10px]">
                          {PAYMENT_ACCOUNT_TYPE_LABELS[acc.type]}
                        </Badge>
                      </div>

                      <p className="text-slate-600">
                        {acc.bankOrProvider}
                        {acc.branch ? ` · ${acc.branch}` : ''}
                      </p>

                      <div className="flex items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-2.5 py-1.5">
                        <div className="min-w-0">
                          <span className="block text-[10px] tracking-wide text-slate-400 uppercase">
                            {acc.type === 'MPESA_PAYBILL'
                              ? 'Paybill Number'
                              : acc.type === 'MPESA_TILL'
                                ? 'Till Number'
                                : 'Account Number'}
                          </span>
                          <span className="font-mono text-sm font-bold text-slate-900">
                            {acc.accountNumber}
                          </span>
                        </div>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-8 shrink-0 gap-1 px-2.5 text-xs"
                          onClick={() => handleCopy(key, acc.accountNumber)}
                        >
                          {copiedKey === key ? (
                            <>
                              <Check className="size-3.5 text-emerald-600" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy className="size-3.5" /> Copy
                            </>
                          )}
                        </Button>
                      </div>

                      {acc.accountName && (
                        <p className="text-slate-600">
                          Account Name: <span className="font-medium text-slate-900">{acc.accountName}</span>
                        </p>
                      )}
                      {acc.referenceFormat && (
                        <p className="rounded bg-emerald-50 px-2 py-1 text-[11px] text-emerald-800">
                          <strong>Ref:</strong> {acc.referenceFormat}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </Card>

          {/* Confirm Your Payment */}
          <Card className="border-emerald-200 bg-emerald-50/40 p-4">
            <div className="space-y-3">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Confirm Your Payment</h3>
                <p className="mt-0.5 text-xs font-medium text-emerald-800">
                  {contact.officeName || 'Accounts / Bursar Office'}
                </p>
              </div>

              <p className="text-xs leading-relaxed text-slate-700">{contact.instructions}</p>

              <div className="space-y-1.5 text-xs text-slate-700">
                {contact.officeHours && (
                  <p className="flex items-center gap-2">
                    <Clock className="size-3.5 shrink-0 text-slate-500" />
                    <span>{contact.officeHours}</span>
                  </p>
                )}
                {contact.phone && (
                  <p className="flex items-center gap-2">
                    <Phone className="size-3.5 shrink-0 text-slate-500" />
                    <span className="font-mono">{contact.phone}</span>
                  </p>
                )}
                {contact.email && (
                  <p className="flex items-center gap-2">
                    <Mail className="size-3.5 shrink-0 text-slate-500" />
                    <span className="break-all">{contact.email}</span>
                  </p>
                )}
              </div>

              <div className="flex flex-col gap-2 pt-1">
                {whatsappUrl && (
                  <Button
                    nativeButton={false}
                    className="h-10 w-full bg-emerald-600 font-semibold text-white hover:bg-emerald-700"
                    render={<a href={whatsappUrl} target="_blank" rel="noopener noreferrer" />}
                  >
                    <MessageCircle className="size-4" /> Send Proof via WhatsApp
                  </Button>
                )}
                {contact.phone && (
                  <Button
                    variant="outline"
                    nativeButton={false}
                    className="h-10 w-full bg-white font-medium"
                    render={<a href={`tel:${contact.phone}`} />}
                  >
                    <Phone className="size-4" /> Call Accounts Office
                  </Button>
                )}
              </div>
            </div>
          </Card>
        </div>

        {/* Left/Main Column: Term Fees & Extra Fees */}
        <div className="order-2 space-y-6 lg:order-1 lg:col-span-2">
          {/* Term Fee Invoices */}
          <div className="space-y-3">
            <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <Wallet className="size-4 text-primary" /> Term Fees
            </h3>
            {termInvoices.length === 0 ? (
              <Card className="items-center gap-2 bg-white py-10 text-center">
                <ReceiptText className="size-8 text-slate-300" />
                <p className="font-medium text-slate-900">No term fee invoices yet</p>
                <p className="text-sm text-slate-500">Term invoices issued by the school will appear here.</p>
              </Card>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {termInvoices.map((inv) => renderInvoiceCard(inv))}
              </div>
            )}
          </div>

          {/* Extra / Other Fees */}
          {extraInvoices.length > 0 && (
            <div className="space-y-3">
              <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                <ReceiptText className="size-4 text-indigo-600" /> Extra &amp; Other Fees
                <Badge variant="secondary" className="text-xs">
                  {extraInvoices.length}
                </Badge>
              </h3>
              <div className="grid gap-4 md:grid-cols-2">
                {extraInvoices.map((inv) => renderInvoiceCard(inv))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Payment History & Receipts */}
      <div className="space-y-3">
        <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
          <ReceiptText className="size-4 text-primary" /> Payment History &amp; Receipts
        </h3>

        {visiblePayments.length === 0 ? (
          <Card className="bg-white py-10 text-center text-sm text-slate-500">
            No payments recorded yet. Once the Bursar confirms your payment, your official receipt will appear here.
          </Card>
        ) : (
          <>
            {/* Mobile stacked cards (< sm) */}
            <div className="space-y-3 sm:hidden">
              {visiblePayments.map((p) => (
                <Card key={p._id} className="space-y-2.5 bg-white p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs font-semibold text-slate-800">{p.receiptNumber}</p>
                      <p className="text-xs text-slate-500">{formatDateTime(p.paidAt ?? p.createdAt)}</p>
                    </div>
                    <Badge className={PAYMENT_BADGE[p.status]}>{PAYMENT_STATUS_LABELS[p.status]}</Badge>
                  </div>
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-slate-900">
                        {p.studentId ? `${p.studentId.firstName} ${p.studentId.lastName}` : '—'}
                      </p>
                      <p className="truncate text-xs text-slate-500">
                        {p.invoiceId?.title ?? p.invoiceId?.invoiceNumber ?? ''}
                      </p>
                    </div>
                    <p
                      className={`shrink-0 font-bold ${
                        p.status === 'REVERSED' ? 'text-slate-400 line-through' : 'text-slate-900'
                      }`}
                    >
                      {formatKes(p.amount)}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2">
                    <div className="flex items-center gap-2 text-xs text-slate-600">
                      <Badge variant="secondary">{PAYMENT_METHOD_LABELS[p.method]}</Badge>
                      <span className="font-mono">{p.reference}</span>
                    </div>
                    <Button variant="outline" size="sm" className="h-8 gap-1" onClick={() => setReceipt(p)}>
                      <Printer className="size-3.5" /> View Receipt
                    </Button>
                  </div>
                  {p.reviewReason && (
                    <p className="text-[11px] leading-snug text-orange-700">{p.reviewReason}</p>
                  )}
                </Card>
              ))}
            </div>

            {/* Desktop table (>= sm) */}
            <Card className="hidden overflow-hidden bg-white p-0 sm:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Receipt</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Learner &amp; Fee</TableHead>
                    <TableHead>Method</TableHead>
                    <TableHead>Reference</TableHead>
                    <TableHead className="text-right">Amount</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Receipt</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visiblePayments.map((p) => (
                    <TableRow key={p._id}>
                      <TableCell className="font-mono text-xs">{p.receiptNumber}</TableCell>
                      <TableCell className="text-xs text-slate-600">
                        {formatDateTime(p.paidAt ?? p.createdAt)}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-slate-900">
                          {p.studentId ? `${p.studentId.firstName} ${p.studentId.lastName}` : '—'}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {p.invoiceId?.title ?? p.invoiceId?.invoiceNumber ?? ''}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="secondary">{PAYMENT_METHOD_LABELS[p.method]}</Badge>
                      </TableCell>
                      <TableCell className="max-w-36 truncate font-mono text-xs text-slate-600">
                        {p.reference}
                      </TableCell>
                      <TableCell
                        className={`text-right font-semibold ${
                          p.status === 'REVERSED' ? 'text-slate-400 line-through' : 'text-slate-900'
                        }`}
                      >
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
            </Card>
          </>
        )}
      </div>

      {onlinePaymentsEnabled && (
        <PaystackPayDialog
          open={!!payInvoice}
          onOpenChange={(open) => !open && setPayInvoice(null)}
          invoice={payInvoice}
        />
      )}

      <ReceiptDialog
        open={!!receipt}
        onOpenChange={(open) => !open && setReceipt(null)}
        payment={receipt}
      />

      <LearnerStatementDialog
        open={!!statementStudentId}
        onOpenChange={(open) => !open && setStatementStudentId(null)}
        studentId={statementStudentId}
      />
    </div>
  );
}
