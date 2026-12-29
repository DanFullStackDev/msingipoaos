'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';
import {
  Ban,
  Banknote,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Download,
  FileSpreadsheet,
  FileText,
  Loader2,
  MessageCircle,
  PlusCircle,
  Receipt,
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
import { formatKes } from '@/lib/format';
import { useAuthStore } from '@/store/authStore';
import {
  INVOICE_CATEGORIES,
  INVOICE_CATEGORY_LABELS,
  INVOICE_STATUSES,
  INVOICE_STATUS_LABELS,
  TERM_NAMES,
  type AcademicYear,
  type Grade,
  type Invoice,
  type InvoiceCategory,
  type InvoiceStatus,
  type InvoiceSummary,
  type Payment,
  type PaymentAccount,
  type Stream,
  type TermName,
} from '@/types';
import { ExtraFeeDialog } from './ExtraFeeDialog';
import { GenerateInvoicesDialog } from './GenerateInvoicesDialog';
import { LearnerStatementDialog } from './LearnerStatementDialog';
import { ManualPaymentDialog } from './ManualPaymentDialog';
import { PaystackPayDialog } from './PaystackPayDialog';
import { ReceiptDialog } from './ReceiptDialog';

const STATUS_BADGE: Record<InvoiceStatus, string> = {
  PAID: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  PARTIAL: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  UNPAID: 'bg-red-50 text-red-700 ring-1 ring-red-200',
  VOID: 'bg-slate-100 text-slate-600 ring-1 ring-slate-200',
};

export function InvoicesTab({
  years,
  grades,
  streams,
  onlinePaymentsEnabled,
  primaryAccount = null,
  refreshToken = 0,
  onSummaryChange,
  onPaymentsChanged,
}: {
  years: AcademicYear[];
  grades: Grade[];
  streams: Stream[];
  onlinePaymentsEnabled: boolean;
  primaryAccount?: PaymentAccount | null;
  refreshToken?: number;
  onSummaryChange: (summary: InvoiceSummary) => void;
  onPaymentsChanged: () => void;
}) {
  const schoolName = useAuthStore((s) => s.school?.name ?? 'our school');
  const [searchInput, setSearchInput] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [selectedYearId, setSelectedYearId] = useState('');
  const [selectedTerm, setSelectedTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [gradeFilter, setGradeFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState(1);

  const activeYear = years.find((y) => y.isCurrent) ?? null;
  const activeTerm = activeYear?.terms.find((t) => t.isCurrent)?.name ?? null;
  const effectiveYearId = selectedYearId || (activeYear?._id ?? 'ALL');
  const effectiveTerm = selectedTerm || (activeTerm ?? 'ALL');

  const [genOpen, setGenOpen] = useState(false);
  const [extraOpen, setExtraOpen] = useState(false);
  const [manualInvoice, setManualInvoice] = useState<Invoice | null>(null);
  const [paystackInvoice, setPaystackInvoice] = useState<Invoice | null>(null);
  const [voidTarget, setVoidTarget] = useState<Invoice | null>(null);
  const [receiptPayment, setReceiptPayment] = useState<Payment | null>(null);
  const [statementStudentId, setStatementStudentId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const fetcher = useCallback(async () => {
    void refreshToken;
    const res = await financeApi.listInvoices({
      page,
      limit: 25,
      academicYearId: effectiveYearId === 'ALL' ? undefined : effectiveYearId,
      termName: effectiveTerm === 'ALL' ? undefined : (effectiveTerm as TermName),
      category: categoryFilter === 'ALL' ? undefined : (categoryFilter as InvoiceCategory),
      gradeId: gradeFilter === 'ALL' ? undefined : gradeFilter,
      status: statusFilter === 'ALL' ? undefined : (statusFilter as InvoiceStatus),
      search: appliedSearch || undefined,
    });
    onSummaryChange(res.summary);
    return res;
  }, [page, effectiveYearId, effectiveTerm, categoryFilter, gradeFilter, statusFilter, appliedSearch, refreshToken, onSummaryChange]);

  const { data, loading, error, reload } = useAsync(fetcher);

  const invoices = data?.invoices ?? [];
  const pagination = data?.pagination ?? { page: 1, limit: 25, total: 0, totalPages: 1 };
  const hasFilters = Boolean(
    appliedSearch ||
      effectiveYearId !== (activeYear?._id ?? 'ALL') ||
      effectiveTerm !== (activeTerm ?? 'ALL') ||
      categoryFilter !== 'ALL' ||
      gradeFilter !== 'ALL' ||
      statusFilter !== 'ALL',
  );

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAppliedSearch(searchInput.trim());
    setPage(1);
  }

  function clearFilters() {
    setSearchInput('');
    setAppliedSearch('');
    setSelectedYearId('');
    setSelectedTerm('');
    setCategoryFilter('ALL');
    setGradeFilter('ALL');
    setStatusFilter('ALL');
    setPage(1);
  }

  async function handleExportArrears() {
    setExportError(null);
    setExporting(true);
    try {
      const { blob, filename } = await financeApi.downloadArrearsCsv({
        academicYearId: effectiveYearId === 'ALL' ? undefined : effectiveYearId,
        termName: effectiveTerm === 'ALL' ? undefined : (effectiveTerm as TermName),
        gradeId: gradeFilter === 'ALL' ? undefined : gradeFilter,
      });
      triggerBlobDownload(blob, filename);
    } catch (err) {
      setExportError(getErrorMessage(err));
    } finally {
      setExporting(false);
    }
  }

  function buildReminderUrl(inv: Invoice): string | null {
    const g = inv.studentId?.primaryGuardian;
    const rawPhone = g?.phone?.trim();
    if (!rawPhone) return null;
    const digits = rawPhone.replace(/\D/g, '');
    if (digits.length < 10) return null;

    const learnerName = inv.studentId
      ? [inv.studentId.firstName, inv.studentId.lastName].filter(Boolean).join(' ')
      : 'your child';
    const feeLabel = inv.category === 'EXTRA_FEE' && inv.title ? inv.title : `${inv.termName} Fees`;
    const payDetail = primaryAccount
      ? ` Payment details: ${primaryAccount.label} (${primaryAccount.bankOrProvider}: ${primaryAccount.accountNumber}${primaryAccount.accountName ? `, ${primaryAccount.accountName}` : ''}).`
      : '';
    const msg = `Dear ${g?.firstName ?? 'Parent/Guardian'}, this is a friendly reminder from ${schoolName} regarding ${learnerName} (${inv.studentId?.admissionNumber ?? ''}). Outstanding balance for ${feeLabel}: ${formatKes(inv.balance)}.${payDetail} Thank you.`;
    return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-slate-500">
          {pagination.total} invoice{pagination.total === 1 ? '' : 's'}
          {hasFilters ? ' matching filters' : ' across the school'}.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="h-10 font-medium"
            disabled={exporting}
            onClick={() => void handleExportArrears()}
          >
            {exporting ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4" />}
            Export Arrears CSV
          </Button>
          <Button
            variant="outline"
            className="h-10 border-emerald-200 bg-emerald-50/70 font-semibold text-emerald-800 hover:bg-emerald-100"
            onClick={() => setExtraOpen(true)}
          >
            <PlusCircle className="size-4 text-emerald-600" /> Introduce Extra Fee
          </Button>
          <Button className="h-10 font-semibold" onClick={() => setGenOpen(true)}>
            <FileSpreadsheet className="size-4" /> Bulk Generate Term Invoices
          </Button>
        </div>
      </div>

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

      {/* Filter bar */}
      <Card className="bg-white p-3">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center">
          <form onSubmit={handleSearchSubmit} className="flex flex-1 gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
              <Input
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search invoice no, learner name, or adm no…"
                className="h-10 pl-9"
              />
            </div>
            <Button type="submit" variant="outline" className="h-10">
              Search
            </Button>
          </form>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:flex lg:flex-wrap lg:items-center">
            <div className="lg:w-36">
              <SimpleSelect
                value={effectiveYearId}
                onValueChange={(v) => {
                  setSelectedYearId(v);
                  setPage(1);
                }}
                options={[
                  { value: 'ALL', label: 'All years' },
                  ...years.map((y) => ({
                    value: y._id,
                    label: y.isCurrent ? `${y.name} (Active)` : y.name,
                  })),
                ]}
              />
            </div>
            <div className="lg:w-32">
              <SimpleSelect
                value={effectiveTerm}
                onValueChange={(v) => {
                  setSelectedTerm(v);
                  setPage(1);
                }}
                options={[
                  { value: 'ALL', label: 'All terms' },
                  ...TERM_NAMES.map((t) => ({ value: t, label: t })),
                ]}
              />
            </div>
            <div className="lg:w-32">
              <SimpleSelect
                value={categoryFilter}
                onValueChange={(v) => {
                  setCategoryFilter(v);
                  setPage(1);
                }}
                options={[
                  { value: 'ALL', label: 'All fees' },
                  ...INVOICE_CATEGORIES.map((c) => ({ value: c, label: INVOICE_CATEGORY_LABELS[c] })),
                ]}
              />
            </div>
            <div className="lg:w-32">
              <SimpleSelect
                value={gradeFilter}
                onValueChange={(v) => {
                  setGradeFilter(v);
                  setPage(1);
                }}
                options={[
                  { value: 'ALL', label: 'All grades' },
                  ...grades.map((g) => ({ value: g._id, label: g.name })),
                ]}
              />
            </div>
            <div className="lg:w-32">
              <SimpleSelect
                value={statusFilter}
                onValueChange={(v) => {
                  setStatusFilter(v);
                  setPage(1);
                }}
                options={[
                  { value: 'ALL', label: 'All statuses' },
                  ...INVOICE_STATUSES.map((s) => ({ value: s, label: INVOICE_STATUS_LABELS[s] })),
                ]}
              />
            </div>
          </div>

          {hasFilters && (
            <Button variant="ghost" size="sm" className="h-10" onClick={clearFilters}>
              <X className="size-4" /> Clear
            </Button>
          )}
        </div>
      </Card>

      <ErrorAlert message={error ?? exportError} />

      <Card className="overflow-hidden bg-white p-0">
        {loading && !data ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="size-4 animate-spin" /> Loading invoices…
          </div>
        ) : invoices.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center">
            <Receipt className="size-8 text-slate-300" />
            <p className="font-medium text-slate-900">No invoices found</p>
            <p className="text-sm text-slate-500">
              {hasFilters
                ? 'Try clearing your filters.'
                : 'Set up Fee Structures, then click “Bulk Generate Term Invoices”.'}
            </p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Invoice No</TableHead>
                <TableHead>Learner</TableHead>
                <TableHead>Term</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead className="text-right">Paid</TableHead>
                <TableHead className="text-right">Balance</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {invoices.map((inv) => {
                const s = inv.studentId;
                const studentName = s
                  ? [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ')
                  : 'Learner';
                const canPay = inv.status === 'UNPAID' || inv.status === 'PARTIAL';
                const canVoid = inv.status === 'UNPAID' && inv.amountPaid === 0;

                return (
                  <TableRow key={inv._id}>
                    <TableCell>
                      <div className="font-mono text-xs font-medium text-slate-700">{inv.invoiceNumber}</div>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <Badge
                          className={
                            inv.category === 'EXTRA_FEE'
                              ? 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-200'
                              : 'bg-slate-100 text-slate-700 ring-1 ring-slate-200'
                          }
                        >
                          {inv.category === 'EXTRA_FEE' ? 'Extra Fee' : 'Term Fee'}
                        </Badge>
                        {inv.isOptional && (
                          <Badge className="bg-amber-50 text-amber-800 ring-1 ring-amber-200">Optional</Badge>
                        )}
                      </div>
                      {inv.category === 'EXTRA_FEE' && inv.title && (
                        <p className="mt-1 max-w-44 truncate text-xs font-medium text-slate-800" title={inv.title}>
                          {inv.title}
                        </p>
                      )}
                      {inv.category === 'EXTRA_FEE' && inv.description && (
                        <p className="max-w-44 truncate text-[11px] text-slate-500" title={inv.description}>
                          {inv.description}
                        </p>
                      )}
                    </TableCell>
                    <TableCell>
                      {s ? (
                        <div>
                          <Link
                            href={`/dashboard/students/${s._id}`}
                            className="font-medium text-slate-900 hover:text-emerald-700 hover:underline"
                          >
                            {studentName}
                          </Link>
                          <div className="text-xs text-slate-500">
                            <span className="font-mono">{s.admissionNumber}</span>
                            {s.currentGradeId?.name ? ` · ${s.currentGradeId.name}` : ''}
                            {s.currentStreamId?.name ? ` ${s.currentStreamId.name}` : ''}
                          </div>
                        </div>
                      ) : (
                        '—'
                      )}
                    </TableCell>
                    <TableCell className="text-slate-600">
                      {inv.academicYearId?.name ? `${inv.academicYearId.name} · ` : ''}
                      {inv.termName}
                    </TableCell>
                    <TableCell className="text-right font-medium text-slate-900">
                      {formatKes(inv.totalAmount)}
                    </TableCell>
                    <TableCell className="text-right text-emerald-700">
                      {formatKes(inv.amountPaid)}
                    </TableCell>
                    <TableCell
                      className={`text-right font-semibold ${
                        inv.balance > 0 && inv.status !== 'VOID'
                          ? inv.status === 'PARTIAL'
                            ? 'text-amber-700'
                            : 'text-red-600'
                          : 'text-slate-500'
                      }`}
                    >
                      {formatKes(inv.balance)}
                    </TableCell>
                    <TableCell>
                      <Badge className={STATUS_BADGE[inv.status]}>
                        {INVOICE_STATUS_LABELS[inv.status]}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex items-center gap-1">
                        {s && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="View full fee statement"
                            title="Full Fee Statement"
                            className="text-slate-500 hover:text-slate-900"
                            onClick={() => setStatementStudentId(s._id)}
                          >
                            <FileText className="size-4" />
                          </Button>
                        )}
                        {canPay && (() => {
                          const waUrl = buildReminderUrl(inv);
                          return waUrl ? (
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              nativeButton={false}
                              aria-label="Send WhatsApp fee reminder"
                              title="Send WhatsApp Balance Reminder"
                              className="text-emerald-600 hover:bg-emerald-50 hover:text-emerald-700"
                              render={<a href={waUrl} target="_blank" rel="noopener noreferrer" />}
                            >
                              <MessageCircle className="size-4" />
                            </Button>
                          ) : null;
                        })()}
                        {canPay && (
                          <>
                            <Button
                              variant="outline"
                              size="sm"
                              className="h-8 gap-1"
                              onClick={() => setManualInvoice(inv)}
                            >
                              <Banknote className="size-3.5 text-primary" /> Record Payment
                            </Button>
                            {onlinePaymentsEnabled && (
                              <Button
                                size="sm"
                                className="h-8 gap-1 font-medium"
                                onClick={() => setPaystackInvoice(inv)}
                              >
                                <CreditCard className="size-3.5" /> Paystack
                              </Button>
                            )}
                          </>
                        )}
                        {canVoid && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Void invoice"
                            className="text-slate-500 hover:text-red-600"
                            onClick={() => setVoidTarget(inv)}
                          >
                            <Ban className="size-4" />
                          </Button>
                        )}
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

      <GenerateInvoicesDialog
        open={genOpen}
        onOpenChange={setGenOpen}
        years={years}
        grades={grades}
        onGenerated={(_res, msg) => {
          setNotice(msg);
          reload();
        }}
      />

      <ExtraFeeDialog
        open={extraOpen}
        onOpenChange={setExtraOpen}
        years={years}
        grades={grades}
        streams={streams}
        onCreated={(msg) => {
          setNotice(msg);
          reload();
        }}
      />

      <ManualPaymentDialog
        open={!!manualInvoice}
        onOpenChange={(open) => !open && setManualInvoice(null)}
        invoice={manualInvoice}
        onRecorded={(payment, msg) => {
          setNotice(msg);
          setReceiptPayment(payment);
          reload();
          onPaymentsChanged();
        }}
      />

      {onlinePaymentsEnabled && (
        <PaystackPayDialog
          open={!!paystackInvoice}
          onOpenChange={(open) => !open && setPaystackInvoice(null)}
          invoice={paystackInvoice}
        />
      )}

      <ReceiptDialog
        open={!!receiptPayment}
        onOpenChange={(open) => !open && setReceiptPayment(null)}
        payment={receiptPayment}
      />

      <LearnerStatementDialog
        open={!!statementStudentId}
        onOpenChange={(open) => !open && setStatementStudentId(null)}
        studentId={statementStudentId}
      />

      <ConfirmDialog
        open={!!voidTarget}
        onOpenChange={(open) => !open && setVoidTarget(null)}
        title={`Void invoice ${voidTarget?.invoiceNumber ?? ''}?`}
        description="This marks the invoice as VOID so it is excluded from arrears and lets you re-invoice the learner for this term."
        confirmLabel="Void Invoice"
        onConfirm={async () => {
          await financeApi.voidInvoice(voidTarget!._id);
          setNotice(`Invoice ${voidTarget!.invoiceNumber} voided.`);
          reload();
        }}
      />
    </div>
  );
}
