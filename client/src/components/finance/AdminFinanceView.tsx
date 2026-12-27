'use client';

import { useCallback, useState } from 'react';
import { AlertCircle, Percent, TrendingUp, Wallet } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ErrorAlert } from '@/components/academics/shared';
import { useAsync } from '@/hooks/useAsync';
import { academicsApi } from '@/lib/api';
import { formatKes } from '@/lib/format';
import type { InvoiceSummary } from '@/types';
import { FeeStructuresTab } from './FeeStructuresTab';
import { InvoicesTab } from './InvoicesTab';
import { PaymentsTab } from './PaymentsTab';

const EMPTY_SUMMARY: InvoiceSummary = {
  totalBilled: 0,
  totalCollected: 0,
  totalBalance: 0,
  collectionRate: 0,
};

export function AdminFinanceView() {
  const [summary, setSummary] = useState<InvoiceSummary>(EMPTY_SUMMARY);
  const [paymentsRefresh, setPaymentsRefresh] = useState(0);

  const metaFetcher = useCallback(async () => {
    const [years, grades] = await Promise.all([
      academicsApi.listYears(),
      academicsApi.listGrades(),
    ]);
    return { years, grades };
  }, []);
  const { data: meta, error } = useAsync(metaFetcher);

  const years = meta?.years ?? [];
  const grades = meta?.grades ?? [];

  const handleSummaryChange = useCallback((next: InvoiceSummary) => {
    setSummary(next);
  }, []);

  const handlePaymentsChanged = useCallback(() => {
    setPaymentsRefresh((n) => n + 1);
  }, []);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Finance</h2>
        <p className="mt-1 text-sm text-slate-500">
          Fee structures, termly invoicing, transactional ledger, and Paystack / M-Pesa fee collection.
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
            Invoices &amp; Balances
          </TabsTrigger>
          <TabsTrigger value="fee-structures" className="px-3">
            Fee Structures
          </TabsTrigger>
          <TabsTrigger value="payments" className="px-3">
            Payment Ledger &amp; Receipts
          </TabsTrigger>
        </TabsList>

        <TabsContent value="invoices">
          <InvoicesTab
            years={years}
            grades={grades}
            onSummaryChange={handleSummaryChange}
            onPaymentsChanged={handlePaymentsChanged}
          />
        </TabsContent>
        <TabsContent value="fee-structures">
          <FeeStructuresTab years={years} grades={grades} />
        </TabsContent>
        <TabsContent value="payments">
          <PaymentsTab refreshToken={paymentsRefresh} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
