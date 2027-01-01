'use client';

import { useCallback, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileText,
  Loader2,
  Printer,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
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
import { assessmentsApi, getErrorMessage, triggerBlobDownload } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import {
  TERM_NAMES,
  type AcademicYear,
  type AutoRemarksTarget,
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
  const userId = useAuthStore((s) => s.user?.id ?? '');
  const activeYear = years.find((y) => y.isCurrent) ?? years[0];
  const activeTerm = activeYear?.terms.find((t) => t.isCurrent)?.name ?? 'Term 1';

  const [yearId, setYearId] = useState(activeYear?._id ?? '');
  const [termName, setTermName] = useState<string>(activeTerm);
  const [gradeId, setGradeId] = useState('ALL');
  const [streamId, setStreamId] = useState('ALL');

  const [readinessOpen, setReadinessOpen] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [publishConfirmOpen, setPublishConfirmOpen] = useState(false);
  const [autoRemarkDialogOpen, setAutoRemarkDialogOpen] = useState(false);
  const [autoRemarkTarget, setAutoRemarkTarget] = useState<AutoRemarksTarget>('CLASS_TEACHER');
  const [autoDrafting, setAutoDrafting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const canPublish = role === 'SCHOOL_ADMIN' || role === 'DEPUTY_HEAD';
  const visibleStreams = gradeId === 'ALL' ? [] : streams.filter((s) => s.gradeId === gradeId);
  const selectedStream = streamId !== 'ALL' ? streams.find((s) => s._id === streamId) ?? null : null;
  const isStreamClassTeacher = Boolean(
    selectedStream?.classTeacher?._id && selectedStream.classTeacher._id === userId,
  );
  const canManageStream = canPublish || isStreamClassTeacher;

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

  const canFetchReadiness = Boolean(yearId && streamId !== 'ALL' && canManageStream);
  const readinessFetcher = useCallback(
    () =>
      assessmentsApi.getReadiness({
        academicYearId: yearId,
        termName: termName as TermName,
        streamId,
      }),
    [yearId, termName, streamId],
  );
  const { data: readiness, reload: reloadReadiness } = useAsync(readinessFetcher, canFetchReadiness);

  const incompleteCoreSubjects =
    readiness?.learningAreas.filter((la) => la.isCore && la.completionPercent < 100) ?? [];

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
      reloadReadiness();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setPublishing(false);
    }
  }

  function handlePublishClick() {
    if (incompleteCoreSubjects.length > 0) {
      setPublishConfirmOpen(true);
      return;
    }
    void togglePublish(true);
  }

  async function handleAutoDraftRemarks() {
    if (!yearId || streamId === 'ALL') return;
    setAutoDrafting(true);
    setActionError(null);
    setNotice(null);
    try {
      const res = await assessmentsApi.autoDraftRemarks({
        academicYearId: yearId,
        termName: termName as TermName,
        streamId,
        target: canPublish ? autoRemarkTarget : 'CLASS_TEACHER',
      });
      setNotice(res.message);
      setAutoRemarkDialogOpen(false);
      reload();
      reloadReadiness();
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setAutoDrafting(false);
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
      triggerBlobDownload(blob, filename);
      setNotice(`Downloaded ${filename}`);
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setExporting(false);
    }
  }

  const rows = data?.rows ?? [];
  const batchPrintHref =
    yearId && streamId !== 'ALL'
      ? `/dashboard/assessments/stream-print?academicYearId=${encodeURIComponent(yearId)}&termName=${encodeURIComponent(termName)}&streamId=${encodeURIComponent(streamId)}`
      : '';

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
          {canManageStream && batchPrintHref && (
            <>
              <Button
                variant="outline"
                className="h-9"
                onClick={() => {
                  setAutoRemarkTarget('CLASS_TEACHER');
                  setAutoRemarkDialogOpen(true);
                }}
              >
                <Sparkles className="size-4 text-primary" /> Auto-Draft Missing Remarks
              </Button>
              <Button
                variant="outline"
                className="h-9"
                nativeButton={false}
                render={<Link href={batchPrintHref} />}
              >
                <Printer className="size-4 text-primary" /> Batch Print Stream
              </Button>
            </>
          )}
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
                onClick={handlePublishClick}
              >
                {publishing ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
                Publish Stream Reports
              </Button>
            </>
          )}
        </div>
      </Card>

      {/* Stream Assessment Readiness Matrix */}
      {canFetchReadiness && readiness && (
        <Card className="overflow-hidden border-slate-200 bg-white">
          <button
            type="button"
            onClick={() => setReadinessOpen((v) => !v)}
            className="flex w-full flex-wrap items-center justify-between gap-2 bg-slate-50 px-4 py-3 text-left"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-slate-900">
                Stream Readiness — {readiness.grade.name} {readiness.stream.name}
              </span>
              {incompleteCoreSubjects.length === 0 && readiness.learningAreas.length > 0 ? (
                <Badge className="bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
                  <CheckCircle2 className="size-3" /> All Core Subjects Complete
                </Badge>
              ) : (
                <Badge className="bg-amber-50 text-amber-800 ring-1 ring-amber-200">
                  <AlertTriangle className="size-3" /> {incompleteCoreSubjects.length} Core Incomplete
                </Badge>
              )}
              {readiness.missingUpiCount > 0 && (
                <Badge className="bg-red-50 text-red-700 ring-1 ring-red-200">
                  {readiness.missingUpiCount} missing UPI
                </Badge>
              )}
            </div>
            <span className="flex items-center gap-2 text-xs text-slate-500">
              <span>
                Remarks: CT {readiness.classRemarksCount}/{readiness.totalStudents} · HT {readiness.headRemarksCount}/{readiness.totalStudents}
              </span>
              {readinessOpen ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
            </span>
          </button>

          {readinessOpen && (
            <div className="space-y-3 border-t border-slate-100 p-4">
              {readiness.missingUpiCount > 0 && (
                <div className="flex items-start gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />
                  <span>
                    <strong>{readiness.missingUpiCount}</strong> learner
                    {readiness.missingUpiCount === 1 ? ' is' : 's are'} missing a NEMIS UPI. Update profiles before uploading to the KNEC CBA portal.
                  </span>
                </div>
              )}

              <div className="flex flex-wrap gap-2">
                {readiness.learningAreas.map((la) => {
                  const done = la.completionPercent === 100 && readiness.totalStudents > 0;
                  return (
                    <div
                      key={la.learningAreaId}
                      className={`flex flex-col rounded-lg border px-3 py-2 text-xs ${
                        done
                          ? 'border-emerald-200 bg-emerald-50/70 text-emerald-900'
                          : 'border-amber-200 bg-amber-50/70 text-amber-950'
                      }`}
                    >
                      <div className="flex items-center gap-1.5 font-semibold">
                        <span>{la.code}</span>
                        <span className="font-normal opacity-80">· {la.name}</span>
                        <Badge
                          className={`ml-1 px-1.5 py-0 text-[10px] ${
                            done
                              ? 'bg-emerald-600 text-white'
                              : 'bg-amber-500 text-white'
                          }`}
                        >
                          {la.completionPercent}%
                        </Badge>
                      </div>
                      <span className="mt-0.5 text-[11px] opacity-80">
                        {la.assessedCount}/{readiness.totalStudents} assessed
                        {la.assignedTeacherName ? ` · ${la.assignedTeacherName}` : ''}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </Card>
      )}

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
                      {student.upi ? (
                        <div className="font-mono text-[11px] text-slate-500">UPI: {student.upi}</div>
                      ) : (
                        <div className="text-[11px] font-medium text-red-600">Missing UPI</div>
                      )}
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

      {/* Pre-Publish Incomplete Core Subjects Warning */}
      <ConfirmDialog
        open={publishConfirmOpen}
        onOpenChange={setPublishConfirmOpen}
        title="Publish incomplete stream reports?"
        description={`Some core learning areas are below 100% completion: ${incompleteCoreSubjects.map((la) => `${la.name} (${la.completionPercent}%)`).join(', ')}. Publishing will make these report cards visible to parents and lock teacher edits.`}
        confirmLabel="Publish Anyway"
        confirmVariant="default"
        onConfirm={async () => {
          await togglePublish(true);
        }}
      />

      {/* Auto-Draft Remarks Dialog */}
      <Dialog open={autoRemarkDialogOpen} onOpenChange={setAutoRemarkDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <Sparkles className="size-4 text-primary" /> Auto-Draft Missing CBE Remarks
            </DialogTitle>
            <DialogDescription>
              Generates personalized, KICD CBE-aligned draft remarks only for learners whose remark is currently blank. Custom remarks are never overwritten.
            </DialogDescription>
          </DialogHeader>

          {canPublish && (
            <div className="space-y-1.5">
              <Label>Remark Target</Label>
              <SimpleSelect
                value={autoRemarkTarget}
                onValueChange={(v) => setAutoRemarkTarget(v as AutoRemarksTarget)}
                options={[
                  { value: 'CLASS_TEACHER', label: 'Class Teacher Remarks' },
                  { value: 'HEAD_TEACHER', label: 'Head of Institution Remarks' },
                ]}
              />
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setAutoRemarkDialogOpen(false)} disabled={autoDrafting}>
              Cancel
            </Button>
            <Button onClick={() => void handleAutoDraftRemarks()} disabled={autoDrafting} className="font-semibold">
              {autoDrafting ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
              {autoDrafting ? 'Drafting…' : 'Draft Missing Remarks'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
