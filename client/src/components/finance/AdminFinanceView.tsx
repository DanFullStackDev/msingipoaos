'use client';

import { useCallback, useState } from 'react';
import { AlertCircle, Percent, TrendingUp, Wallet } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ErrorAlert } from '@/components/academics/shared';
import { useAsync } from '@/hooks/useAsync';
import { academicsApi, financeApi } from '@/lib/api';
import { formatKes } from '@/lib/format';
import type { FinanceSettings, InvoiceSummary } from '@/types';
import { FeeStructuresTab } from './FeeStructuresTab';
import { InvoicesTab } from './InvoicesTab';
import { PaymentsTab } from './PaymentsTab';
import { PaymentSettingsTab } from './PaymentSettingsTab';

const DEFAULT_SETTINGS: FinanceSettings = {
  onlinePaymentsEnabled: false,
  paymentAccounts: [],
  confirmationContact: {
    officeName: 'Accounts / Bursar Office',
    instructions:
      "After paying via M-Pesa or Bank, forward the confirmation SMS or deposit slip to our Accounts Office with your child's name and Admission Number. Your balance will be updated within 24 hours.",
  },
};

const EMPTY_SUMMARY: InvoiceSummary = {
  totalBilled: 0,
  totalCollected: 0,
  totalBalance: 0,
  collectionRate: 0,
};

export function AdminFinanceView() {
  const [summary, setSummary] = useState<InvoiceSummary>(EMPTY_SUMMARY);
  const [paymentsRefresh, setPaymentsRefresh] = useState(0);
  const [settingsOverride, setSettingsOverride] = useState<FinanceSettings | null>(null);

  const metaFetcher = useCallback(async () => {
    const [years, grades, streams, settings] = await Promise.all([
      academicsApi.listYears(),
      academicsApi.listGrades(),
      academicsApi.listStreams(),
      financeApi.getSettings(),
    ]);
    return { years, grades, streams, settings };
  }, []);
  const { data: meta, error } = useAsync(metaFetcher);

  const years = meta?.years ?? [];
  const grades = meta?.grades ?? [];
  const streams = meta?.streams ?? [];
  const settings = settingsOverride ?? meta?.settings ?? DEFAULT_SETTINGS;
  const onlinePaymentsEnabled = Boolean(settings.onlinePaymentsEnabled);

  const handleSummaryChange = useCallback((next: InvoiceSummary) => {
    setSummary(next);
  }, []);

  const handlePaymentsChanged = useCallback(() => {
    setPaymentsRefresh((n) => n + 1);
  }, []);

  const handleSettingsSaved = useCallback((updated: FinanceSettings) => {
    setSettingsOverride(updated);
  }, []);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Finance</h2>
        <p className="mt-1 text-sm text-slate-500">
          {onlinePaymentsEnabled
            ? 'Fee structures, termly & extra fees, bursar ledger, and Paystack / M-Pesa collection.'
            : 'Manual-first bursar ledger: termly & extra fees, recorded M-Pesa/Bank/Cash/Cheque payments, receipts, and parent payment instructions.'}
        </p>
      </div>

      <ErrorAlert message={error} />

      {/* Top KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card className="bg-white">
          <CardContent className="flex items-start justify-between pt-5">
            <div className="space-y-1">
              <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">Total Billed</p>
              <p className="text-2xl font-bold tracking-tight text-slate-900">
                {formatKes(summary.totalBilled)}
              </p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
              <Wallet className="size-5" />
            </span>
          </CardContent>
        </Card>

        <Card className="bg-white">
          <CardContent className="flex items-start justify-between pt-5">
            <div className="space-y-1">
              <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">Total Collected</p>
              <p className="text-2xl font-bold tracking-tight text-emerald-700">
                {formatKes(summary.totalCollected)}
              </p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <TrendingUp className="size-5" />
            </span>
          </CardContent>
        </Card>

        <Card className="bg-white">
          <CardContent className="flex items-start justify-between pt-5">
            <div className="space-y-1">
              <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">
                Outstanding Arrears
              </p>
              <p
                className={`text-2xl font-bold tracking-tight ${
                  summary.totalBalance > 0 ? 'text-red-600' : 'text-slate-900'
                }`}
              >
                {formatKes(summary.totalBalance)}
              </p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-red-50 text-red-600">
              <AlertCircle className="size-5" />
            </span>
          </CardContent>
        </Card>

        <Card className="bg-white">
          <CardContent className="flex items-start justify-between pt-5">
            <div className="space-y-1">
              <p className="text-xs font-medium tracking-wide text-slate-500 uppercase">Collection Rate</p>
              <p className="text-2xl font-bold tracking-tight text-slate-900">
                {summary.collectionRate}%
              </p>
            </div>
            <span className="flex size-10 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <Percent className="size-5" />
            </span>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="invoices" className="space-y-4">
        <TabsList className="h-10 w-full justify-start overflow-x-auto p-1 sm:w-fit">
          <TabsTrigger value="invoices" className="px-3">
            Invoices &amp; Extra Fees
          </TabsTrigger>
          <TabsTrigger value="fee-structures" className="px-3">
            Fee Structures
          </TabsTrigger>
          <TabsTrigger value="payments" className="px-3">
            Payment Ledger &amp; Receipts
          </TabsTrigger>
          <TabsTrigger value="settings" className="px-3">
            Payment Accounts &amp; Instructions
          </TabsTrigger>
        </TabsList>

        <TabsContent value="invoices" keepMounted>
          <InvoicesTab
            years={years}
            grades={grades}
            streams={streams}
            onlinePaymentsEnabled={onlinePaymentsEnabled}
            onSummaryChange={handleSummaryChange}
            onPaymentsChanged={handlePaymentsChanged}
          />
        </TabsContent>
        <TabsContent value="fee-structures" keepMounted>
          <FeeStructuresTab years={years} grades={grades} />
        </TabsContent>
        <TabsContent value="payments" keepMounted>
          <PaymentsTab refreshToken={paymentsRefresh} />
        </TabsContent>
        <TabsContent value="settings">
          {meta ? (
            <PaymentSettingsTab settings={settings} onSaved={handleSettingsSaved} />
          ) : (
            <Card className="bg-white p-8 text-center text-sm text-slate-500">
              Loading payment settings…
            </Card>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
