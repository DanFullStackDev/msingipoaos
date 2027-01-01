'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Printer,
  Save,
  Sparkles,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ErrorAlert } from '@/components/academics/shared';
import { ReportCardDocument } from '@/components/assessments/ReportCardDocument';
import { useAsync } from '@/hooks/useAsync';
import { assessmentsApi, getErrorMessage } from '@/lib/api';
import { getCbeRemarkPresets } from '@/lib/cbeRemarks';
import { toInputDate } from '@/lib/format';
import { useAuthStore } from '@/store/authStore';
import {
  ASSESSMENT_ACCESS_ROLES,
  type ReportCardResponse,
  type Role,
  type TermName,
} from '@/types';

function RemarksEditor({
  report,
  role,
  onSaved,
}: {
  report: ReportCardResponse;
  role: Role;
  onSaved: () => void;
}) {
  const isAdminOrDeputy = role === 'SCHOOL_ADMIN' || role === 'DEPUTY_HEAD';
  const lockedForTeacher = !isAdminOrDeputy && Boolean(report.termReport?.isPublished);
  const [classRemark, setClassRemark] = useState(report.termReport?.classTeacherRemark ?? '');
  const [headRemark, setHeadRemark] = useState(report.termReport?.headTeacherRemark ?? '');
  const [nextOpens, setNextOpens] = useState(
    report.termReport?.nextTermOpensOn ? toInputDate(report.termReport.nextTermOpensOn) : '',
  );
  const [isPublished, setIsPublished] = useState(Boolean(report.termReport?.isPublished));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const classPresets = getCbeRemarkPresets(report, 'CLASS_TEACHER');
  const headPresets = getCbeRemarkPresets(report, 'HEAD_TEACHER');

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSavedMsg(null);
    try {
      const payload = isAdminOrDeputy
        ? {
            academicYearId: report.academicYear._id,
            termName: report.termName,
            classTeacherRemark: classRemark.trim() || null,
            headTeacherRemark: headRemark.trim() || null,
            nextTermOpensOn: nextOpens || null,
            isPublished,
          }
        : {
            academicYearId: report.academicYear._id,
            termName: report.termName,
            classTeacherRemark: classRemark.trim() || null,
          };
      const res = await assessmentsApi.updateReportRemarks(report.student._id, payload);
      setSavedMsg(res.message);
      onSaved();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="no-print bg-white">
      <CardHeader>
        <CardTitle className="text-base">Update Report Card Remarks &amp; Publish Status</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="space-y-4">
          {lockedForTeacher && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              This report card is published and locked. Ask a School Admin or Deputy Head to unpublish it before editing remarks.
            </div>
          )}
          <ErrorAlert message={error} />
          {savedMsg && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
              <CheckCircle2 className="size-4 shrink-0" /> {savedMsg}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="ct-remark">Class Teacher’s Remark</Label>
            {!lockedForTeacher && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-800">
                  <Sparkles className="size-3 text-emerald-600" /> CBE presets:
                </span>
                {classPresets.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setClassRemark(preset.text)}
                    className="rounded-full border border-emerald-200 bg-emerald-50/70 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800 transition-colors hover:bg-emerald-100"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            )}
            <Textarea
              id="ct-remark"
              disabled={lockedForTeacher}
              value={classRemark}
              onChange={(e) => setClassRemark(e.target.value)}
              placeholder="Write constructive CBE competency observations…"
              className="min-h-20 text-sm"
            />
          </div>

          {isAdminOrDeputy && (
            <>
              <div className="space-y-2">
                <Label htmlFor="ht-remark">Head of Institution’s Remark</Label>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600">
                    <Sparkles className="size-3 text-primary" /> Presets:
                  </span>
                  {headPresets.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setHeadRemark(preset.text)}
                      className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[11px] font-medium text-slate-700 transition-colors hover:bg-slate-100"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
                <Textarea
                  id="ht-remark"
                  value={headRemark}
                  onChange={(e) => setHeadRemark(e.target.value)}
                  placeholder="Head Teacher / Principal comment…"
                  className="min-h-20 text-sm"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2 sm:items-end">
                <div className="space-y-1.5">
                  <Label htmlFor="next-term-date">Next Term Opens On</Label>
                  <Input
                    id="next-term-date"
                    type="date"
                    value={nextOpens}
                    onChange={(e) => setNextOpens(e.target.value)}
                    className="h-10"
                  />
                </div>

                <label
                  className={`flex h-10 cursor-pointer items-center gap-2.5 rounded-lg border px-3 text-sm transition-colors ${
                    isPublished
                      ? 'border-emerald-500 bg-emerald-50 text-emerald-900'
                      : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    className="size-4 accent-emerald-500"
                    checked={isPublished}
                    onChange={(e) => setIsPublished(e.target.checked)}
                  />
                  <span className="font-medium">Published (visible to Parents)</span>
                </label>
              </div>
            </>
          )}

          <div className="flex justify-end">
            <Button type="submit" disabled={saving || lockedForTeacher} className="font-semibold">
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
              Save Remarks
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function ReportCardContent() {
  const params = useParams<{ studentId: string }>();
  const searchParams = useSearchParams();
  const router = useRouter();
  const token = useAuthStore((s) => s.token);
  const userId = useAuthStore((s) => s.user?.id);
  const role = useAuthStore((s) => s.user?.role);

  const studentId = params?.studentId ?? '';
  const academicYearId = searchParams.get('academicYearId') ?? undefined;
  const termName = (searchParams.get('termName') ?? undefined) as TermName | undefined;

  useEffect(() => {
    if (role && !ASSESSMENT_ACCESS_ROLES.includes(role)) {
      router.replace('/dashboard');
    }
  }, [role, router]);

  const canAccess = Boolean(token && role && ASSESSMENT_ACCESS_ROLES.includes(role) && studentId);
  const fetcher = useCallback(
    () => assessmentsApi.getReportCard(studentId, { academicYearId, termName }),
    [studentId, academicYearId, termName],
  );
  const { data: report, loading, error, reload } = useAsync(fetcher, canAccess);

  if (!role || !ASSESSMENT_ACCESS_ROLES.includes(role)) return null;

  if (loading && !report) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500">
        <Loader2 className="size-4 animate-spin" /> Loading CBE report card…
      </div>
    );
  }

  if (error || !report) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/dashboard/assessments" />}>
          <ArrowLeft className="size-4" /> Back to Assessments
        </Button>
        <ErrorAlert message={error ?? 'Report card not found.'} />
      </div>
    );
  }

  const classTeacher = report.student.currentStreamId?.classTeacherId;
  const canEditRemarks =
    role === 'SCHOOL_ADMIN' ||
    role === 'DEPUTY_HEAD' ||
    (Boolean(classTeacher?._id) && classTeacher?._id === userId);

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/dashboard/assessments" />}>
          <ArrowLeft className="size-4" /> Back to Assessments
        </Button>
        <div className="flex items-center gap-2">
          {report.termReport?.isPublished ? (
            <Badge className="bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">Published</Badge>
          ) : (
            <Badge className="bg-amber-50 text-amber-800 ring-1 ring-amber-200">Draft</Badge>
          )}
          <Button onClick={() => window.print()} className="h-9 font-semibold">
            <Printer className="size-4" /> Print / Save as PDF
          </Button>
        </div>
      </div>

      <div id="printable-report-card">
        <ReportCardDocument report={report} />
      </div>

      {canEditRemarks && (
        <RemarksEditor
          key={`${report.academicYear._id}-${report.termName}-${report.termReport?.updatedAt ?? 'new'}`}
          report={report}
          role={role}
          onSaved={reload}
        />
      )}
    </div>
  );
}

export default function ReportCardPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500">
          <Loader2 className="size-4 animate-spin" /> Loading report card…
        </div>
      }
    >
      <ReportCardContent />
    </Suspense>
  );
}
