'use client';

import { useCallback } from 'react';
import Link from 'next/link';
import { ExternalLink, FileText, FolderOpen, Loader2, Printer } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ErrorAlert } from '@/components/academics/shared';
import { useAsync } from '@/hooks/useAsync';
import { assessmentsApi } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { RUBRIC_BADGE_STYLES } from './rubricStyles';

const isSafeHttpUrl = (url?: string) => Boolean(url && /^https?:\/\//i.test(url.trim()));

export function ParentAssessmentsView() {
  const fetcher = useCallback(async () => {
    const [reportsRes, portfoliosRes] = await Promise.all([
      assessmentsApi.listParentReportCards(),
      assessmentsApi.listPortfolios({ page: 1, limit: 50 }),
    ]);
    return { ...reportsRes, portfolios: portfoliosRes.items };
  }, []);

  const { data, loading, error } = useAsync(fetcher);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500">
        <Loader2 className="size-4 animate-spin" /> Loading CBE progress reports…
      </div>
    );
  }

  const publishedReports = data?.publishedReports ?? [];
  const portfolios = data?.portfolios ?? [];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900">
          CBE Progress Reports &amp; Portfolios
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          View published termly CBE report cards and digital portfolio evidence for your children.
        </p>
      </div>

      <ErrorAlert message={error} />

      {/* Published Report Cards */}
      <div className="space-y-3">
        <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
          <FileText className="size-4 text-primary" /> Published Report Cards
        </h3>

        {publishedReports.length === 0 ? (
          <Card className="items-center gap-2 bg-white py-12 text-center">
            <FileText className="size-8 text-slate-300" />
            <p className="font-medium text-slate-900">No published report cards yet</p>
            <p className="text-sm text-slate-500">
              Once the school publishes your child’s term report card, it will appear here.
            </p>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {publishedReports.map((rep) => {
              const s = rep.studentId;
              const studentName = s
                ? [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ')
                : 'Learner';
              const yearId = rep.academicYearId?._id ?? '';
              const href = s
                ? `/dashboard/assessments/report-card/${s._id}?academicYearId=${encodeURIComponent(yearId)}&termName=${encodeURIComponent(rep.termName)}`
                : '/dashboard/assessments';

              return (
                <Card key={rep._id} className="flex flex-col gap-3 bg-white p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-semibold text-slate-900">{studentName}</h4>
                      <p className="text-xs text-slate-500">
                        <span className="font-mono">{s?.admissionNumber}</span>
                        {s?.currentGradeId?.name ? ` · ${s.currentGradeId.name}` : ''}
                        {s?.currentStreamId?.name ? ` ${s.currentStreamId.name}` : ''}
                      </p>
                    </div>
                    <Badge className="bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
                      Published
                    </Badge>
                  </div>

                  <p className="text-sm text-slate-600">
                    {rep.academicYearId?.name ?? ''} · {rep.termName}
                  </p>

                  <Button className="mt-auto h-10 w-full font-semibold" nativeButton={false} render={<Link href={href} />}>
                    <Printer className="size-4" /> View / Print Report Card
                  </Button>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Digital Portfolio */}
      <div className="space-y-3">
        <h3 className="flex items-center gap-2 text-base font-semibold text-slate-900">
          <FolderOpen className="size-4 text-primary" /> Digital Learner Portfolios
        </h3>

        {portfolios.length === 0 ? (
          <Card className="items-center gap-2 bg-white py-12 text-center">
            <FolderOpen className="size-8 text-slate-300" />
            <p className="font-medium text-slate-900">No portfolio items yet</p>
            <p className="text-sm text-slate-500">
              Teacher-uploaded SBA projects and CSL artifacts will appear here.
            </p>
          </Card>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {portfolios.map((item) => {
              const s = item.studentId;
              const studentName = s
                ? [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ')
                : 'Learner';
              return (
                <Card key={item._id} className="flex flex-col gap-3 bg-white p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <h4 className="font-semibold text-slate-900">{item.title}</h4>
                      <p className="text-xs text-slate-500">{studentName}</p>
                    </div>
                    {item.rubric && (
                      <Badge className={RUBRIC_BADGE_STYLES[item.rubric]}>{item.rubric}</Badge>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {item.learningAreaId && (
                      <Badge variant="secondary">{item.learningAreaId.name}</Badge>
                    )}
                    {item.strandName && <Badge variant="outline">{item.strandName}</Badge>}
                    <Badge variant="outline" className="text-xs text-slate-500">
                      {item.academicYearId?.name ?? ''} {item.termName}
                    </Badge>
                  </div>

                  {item.description && <p className="text-sm text-slate-600">{item.description}</p>}

                  <div className="mt-auto flex items-center justify-between border-t border-slate-100 pt-2.5">
                    <span className="text-[11px] text-slate-400">{formatDate(item.createdAt)}</span>
                    {isSafeHttpUrl(item.evidenceUrl) && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 gap-1"
                        nativeButton={false}
                        render={<a href={item.evidenceUrl} target="_blank" rel="noopener noreferrer" />}
                      >
                        <ExternalLink className="size-3.5 text-primary" /> Open Evidence
                      </Button>
                    )}
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
