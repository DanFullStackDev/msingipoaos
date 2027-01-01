'use client';

import { Suspense, useCallback, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Loader2, Printer } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorAlert } from '@/components/academics/shared';
import { ReportCardDocument } from '@/components/assessments/ReportCardDocument';
import { useAsync } from '@/hooks/useAsync';
import { assessmentsApi } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { ASSESSMENT_ACCESS_ROLES, REPORT_REMARK_ROLES, type TermName } from '@/types';

function StreamPrintContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = useAuthStore((s) => s.token);
  const role = useAuthStore((s) => s.user?.role);

  const academicYearId = searchParams.get('academicYearId') ?? '';
  const termName = (searchParams.get('termName') ?? '') as TermName;
  const streamId = searchParams.get('streamId') ?? '';

  useEffect(() => {
    if (role && !REPORT_REMARK_ROLES.includes(role)) {
      router.replace(ASSESSMENT_ACCESS_ROLES.includes(role) ? '/dashboard/assessments' : '/dashboard');
    }
  }, [role, router]);

  const canFetch = Boolean(
    token && role && REPORT_REMARK_ROLES.includes(role) && academicYearId && termName && streamId,
  );
  const fetcher = useCallback(
    () => assessmentsApi.getStreamPrint({ academicYearId, termName, streamId }),
    [academicYearId, termName, streamId],
  );
  const { data, loading, error } = useAsync(fetcher, canFetch);

  if (role && !REPORT_REMARK_ROLES.includes(role)) return null;

  if (!academicYearId || !termName || !streamId) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/dashboard/assessments" />}>
          <ArrowLeft className="size-4" /> Back to Assessments
        </Button>
        <ErrorAlert message="Missing academicYearId, termName, or streamId in the URL." />
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500">
        <Loader2 className="size-4 animate-spin" /> Preparing stream report book…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/dashboard/assessments" />}>
          <ArrowLeft className="size-4" /> Back to Assessments
        </Button>
        <ErrorAlert message={error ?? 'Could not load stream report cards.'} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/dashboard/assessments" />}>
            <ArrowLeft className="size-4" /> Back
          </Button>
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {data.grade.name} {data.stream.name} — Batch Report Book
            </h2>
            <p className="text-xs text-slate-500">
              {data.academicYear.name} · {data.termName} · {data.reports.length} learner
              {data.reports.length === 1 ? '' : 's'}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="secondary">{data.reports.length} A4 pages</Badge>
          <Button onClick={() => window.print()} disabled={data.reports.length === 0} className="h-9 font-semibold">
            <Printer className="size-4" /> Print / Save All as PDF
          </Button>
        </div>
      </div>

      {data.reports.length === 0 ? (
        <Card className="bg-white p-12 text-center text-sm text-slate-500">
          No learners found in this stream for the selected term.
        </Card>
      ) : (
        <div id="printable-report-book" className="space-y-8 print:space-y-0">
          {data.reports.map((report) => (
            <div key={report.student._id} className="report-book-page">
              <ReportCardDocument report={report} />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function StreamPrintPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500">
          <Loader2 className="size-4 animate-spin" /> Loading batch print view…
        </div>
      }
    >
      <StreamPrintContent />
    </Suspense>
  );
}
