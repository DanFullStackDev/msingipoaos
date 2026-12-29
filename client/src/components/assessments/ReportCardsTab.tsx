'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Download,
  FileText,
  Loader2,
  Send,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { ErrorAlert, SimpleSelect } from '@/components/academics/shared';
import { useAsync } from '@/hooks/useAsync';
import { assessmentsApi, getErrorMessage } from '@/lib/api';
import {
  TERM_NAMES,
  type AcademicYear,
  type Grade,
  type Role,
  type Stream,
  type TermName,
} from '@/types';

export function ReportCardsTab({
  role,
  years,
  grades,
  streams,
}: {
  role: Role;
  years: AcademicYear[];
  grades: Grade[];
  streams: Stream[];
}) {
  const activeYear = years.find((y) => y.isCurrent) ?? years[0];
  const activeTerm = activeYear?.terms.find((t) => t.isCurrent)?.name ?? 'Term 1';

  const [yearId, setYearId] = useState(activeYear?._id ?? '');
  const [termName, setTermName] = useState<string>(activeTerm);
  const [gradeId, setGradeId] = useState('ALL');
  const [streamId, setStreamId] = useState('ALL');

  const [publishing, setPublishing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const canPublish = role === 'SCHOOL_ADMIN' || role === 'DEPUTY_HEAD';
  const visibleStreams = gradeId === 'ALL' ? [] : streams.filter((s) => s.gradeId === gradeId);

  const fetcher = useCallback(
    () =>
      assessmentsApi.listStaffReportCards({
        academicYearId: yearId || undefined,
        termName: termName as TermName,
        gradeId: gradeId === 'ALL' ? undefined : gradeId,
        streamId: streamId === 'ALL' ? undefined : streamId,
      }),
    [yearId, termName, gradeId, streamId],
  );
  const { data, loading, error, reload } = useAsync(fetcher, Boolean(yearId));

  async function togglePublish(isPublished: boolean) {
    if (!yearId || streamId === 'ALL') return;
    setPublishing(true);
    setActionError(null);
    setNotice(null);
    try {
      const res = await assessmentsApi.publishStreamReports({
        academicYearId: yearId,
        termName: termName as TermName,
        streamId,
        isPublished,
      });
      setNotice(res.message);
      reload();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setPublishing(false);
    }
  }

  async function handleExportKnec() {
    if (!yearId || gradeId === 'ALL') return;
    setExporting(true);
    setActionError(null);
    try {
      const { blob, filename } = await assessmentsApi.downloadKnecCsv({
        academicYearId: yearId,
        termName: termName as TermName,
        gradeId,
        streamId: streamId === 'ALL' ? undefined : streamId,
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice(`Downloaded ${filename}`);
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setExporting(false);
    }
  }

  const rows = data?.rows ?? [];

  return (
    <div className="space-y-4">
      <Card className="bg-white p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label>Academic Year</Label>
            <SimpleSelect
              value={yearId}
              onValueChange={setYearId}
              placeholder="Select year"
              options={years.map((y) => ({ value: y._id, label: y.isCurrent ? `${y.name} (Active)` : y.name }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Term</Label>
            <SimpleSelect
              value={termName}
              onValueChange={setTermName}
              options={TERM_NAMES.map((t) => ({ value: t, label: t }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Grade</Label>
            <SimpleSelect
              value={gradeId}
              onValueChange={(v) => {
                setGradeId(v);
                setStreamId('ALL');
              }}
              options={[
                { value: 'ALL', label: 'All grades' },
                ...grades.map((g) => ({ value: g._id, label: g.name })),
              ]}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Stream</Label>
            <SimpleSelect
              value={streamId}
              onValueChange={setStreamId}
              disabled={gradeId === 'ALL'}
              options={[
                { value: 'ALL', label: gradeId === 'ALL' ? 'Select grade first' : 'All streams' },
                ...visibleStreams.map((s) => ({ value: s._id, label: s.name })),
              ]}
            />
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-slate-100 pt-3">
          <Button
            variant="outline"
            className="h-9"
            disabled={!yearId || gradeId === 'ALL' || exporting}
            onClick={() => void handleExportKnec()}
          >
            {exporting ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4 text-primary" />}
            Export KNEC CSV
          </Button>
          {canPublish && (
            <>
              <Button
                variant="outline"
                className="h-9"
                disabled={!yearId || streamId === 'ALL' || publishing}
                onClick={() => void togglePublish(false)}
              >
                Unpublish Stream
              </Button>
              <Button
                className="h-9 font-semibold"
                disabled={!yearId || streamId === 'ALL' || publishing}
                onClick={() => void togglePublish(true)}
              >
                {publishing ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                Publish Stream Reports
              </Button>
            </>
          )}
        </div>
      </Card>

      {notice && (
        <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" />
            <span>{notice}</span>
          </div>
          <button type="button" aria-label="Dismiss" onClick={() => setNotice(null)}>
            <X className="size-4 text-emerald-700" />
          </button>
        </div>
      )}

      <ErrorAlert message={error ?? actionError} />

      <Card className="overflow-hidden bg-white p-0">
        {loading && !data ? (
          <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
            <Loader2 className="size-4 animate-spin" /> Loading report cards…
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-16 text-center">
            <FileText className="size-8 text-slate-300" />
            <p className="font-medium text-slate-900">No learners found</p>
            <p className="text-sm text-slate-500">Adjust the grade or stream filter above.</p>
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Adm No</TableHead>
                <TableHead>Learner</TableHead>
                <TableHead>Grade &amp; Stream</TableHead>
                <TableHead>Learning Areas Assessed</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Report Card</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map(({ student, termReport, assessedLearningAreas }) => {
                const name = [student.firstName, student.middleName, student.lastName]
                  .filter(Boolean)
                  .join(' ');
                const published = Boolean(termReport?.isPublished);
                const href = `/dashboard/assessments/report-card/${student._id}?academicYearId=${encodeURIComponent(yearId)}&termName=${encodeURIComponent(termName)}`;

                return (
                  <TableRow key={student._id}>
                    <TableCell className="font-mono text-xs font-medium text-slate-700">
                      {student.admissionNumber}
                    </TableCell>
                    <TableCell>
                      <div className="font-medium text-slate-900">{name}</div>
                      {student.upi && <div className="font-mono text-[11px] text-slate-500">UPI: {student.upi}</div>}
                    </TableCell>
                    <TableCell>
                      {student.currentGradeId?.name} {student.currentStreamId?.name}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{assessedLearningAreas} assessed</Badge>
                    </TableCell>
                    <TableCell>
                      {published ? (
                        <Badge className="bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
                          Published
                        </Badge>
                      ) : (
                        <Badge className="bg-amber-50 text-amber-800 ring-1 ring-amber-200">
                          Draft
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="outline" size="sm" className="h-8 gap-1" nativeButton={false} render={<Link href={href} />}>
                        <FileText className="size-3.5 text-primary" /> View / Print Report Card
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </Card>
    </div>
  );
}
