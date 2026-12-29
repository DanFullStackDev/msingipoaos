'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  GraduationCap,
  Loader2,
  Printer,
  Save,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ErrorAlert } from '@/components/academics/shared';
import { RUBRIC_BADGE_STYLES } from '@/components/assessments/rubricStyles';
import { useAsync } from '@/hooks/useAsync';
import { assessmentsApi, getErrorMessage } from '@/lib/api';
import { formatDate, toInputDate } from '@/lib/format';
import { useAuthStore } from '@/store/authStore';
import {
  ASSESSMENT_ACCESS_ROLES,
  CBE_RUBRICS,
  CURRICULUM_LEVEL_LABELS,
  RUBRIC_LABELS,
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

          <div className="space-y-1.5">
            <Label htmlFor="ct-remark">Class Teacher’s Remark</Label>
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
              <div className="space-y-1.5">
                <Label htmlFor="ht-remark">Head of Institution’s Remark</Label>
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

  const { school, academicYear, student, termReport, learningAreas, summary } = report;
  const studentName = [student.firstName, student.middleName, student.lastName]
    .filter(Boolean)
    .join(' ');
  const classTeacher = student.currentStreamId?.classTeacherId;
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
          {termReport?.isPublished ? (
            <Badge className="bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">Published</Badge>
          ) : (
            <Badge className="bg-amber-50 text-amber-800 ring-1 ring-amber-200">Draft</Badge>
          )}
          <Button onClick={() => window.print()} className="h-9 font-semibold">
            <Printer className="size-4" /> Print / Save as PDF
          </Button>
        </div>
      </div>

      {/* Printable Official Kenyan CBE Termly Progress Report */}
      <article
        id="printable-report-card"
        className="space-y-6 rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8"
      >
        {/* School Header */}
        <header className="flex flex-col items-center gap-2 border-b-2 border-[#0F172A] pb-4 text-center sm:flex-row sm:justify-between sm:text-left">
          <div className="flex items-center gap-3">
            <span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-[#0F172A] text-emerald-400">
              <GraduationCap className="size-8" />
            </span>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-[#0F172A] sm:text-2xl">
                {school?.name ?? 'MsingiPoaOS School'}
              </h1>
              <p className="text-xs text-slate-600">
                School Code: <span className="font-mono font-medium">{school?.code}</span>
                {school?.address ? ` · ${school.address}` : ''}
                {school?.phone ? ` · ${school.phone}` : ''}
              </p>
            </div>
          </div>

          <div className="sm:text-right">
            <p className="text-xs font-semibold tracking-wider text-emerald-700 uppercase">
              CBE Termly Progress Report
            </p>
            <p className="text-sm font-bold text-slate-900">
              {academicYear.name} — {report.termName}
            </p>
          </div>
        </header>

        {/* Learner Bio */}
        <section className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-sm sm:grid-cols-4">
          <div className="col-span-2">
            <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Learner Name</p>
            <p className="font-semibold text-slate-900">{studentName}</p>
          </div>
          <div>
            <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Admission No</p>
            <p className="font-mono font-medium text-slate-900">{student.admissionNumber}</p>
          </div>
          <div>
            <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">NEMIS UPI</p>
            <p className="font-mono font-medium text-slate-900">{student.upi || '—'}</p>
          </div>
          <div>
            <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Grade &amp; Stream</p>
            <p className="font-medium text-slate-900">
              {student.currentGradeId?.name} {student.currentStreamId?.name}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Curriculum Level</p>
            <p className="font-medium text-slate-900">
              {student.currentGradeId?.level ? CURRICULUM_LEVEL_LABELS[student.currentGradeId.level] : '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Class Teacher</p>
            <p className="font-medium text-slate-900">
              {classTeacher ? `${classTeacher.firstName} ${classTeacher.lastName}` : '—'}
            </p>
          </div>
          <div>
            <p className="text-[11px] font-semibold tracking-wide text-slate-500 uppercase">Overall Performance</p>
            {summary.overallRubric ? (
              <Badge className={RUBRIC_BADGE_STYLES[summary.overallRubric]}>
                {summary.overallRubric} ({summary.overallAveragePoints})
              </Badge>
            ) : (
              <p className="text-slate-400">Not assessed</p>
            )}
          </div>
        </section>

        {/* Learning Areas Table (NO 8-4-4 class ranking) */}
        <section className="space-y-2">
          <h2 className="text-xs font-bold tracking-wider text-slate-600 uppercase">
            Learning Area Competency Summary
          </h2>

          {learningAreas.length === 0 ? (
            <p className="rounded-lg border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500">
              No assessments have been recorded for this term yet.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-slate-200">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#0F172A] text-xs font-semibold text-white uppercase">
                  <tr>
                    <th className="px-3 py-2.5">Learning Area</th>
                    <th className="px-3 py-2.5">Strands / Assessments</th>
                    <th className="px-3 py-2.5 text-center">Performance Level</th>
                    <th className="px-3 py-2.5">Teacher Remarks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {learningAreas.map((la) => (
                    <tr key={la.learningArea._id} className="align-top">
                      <td className="px-3 py-3">
                        <p className="font-semibold text-slate-900">{la.learningArea.name}</p>
                        <p className="font-mono text-[11px] text-slate-500">{la.learningArea.code}</p>
                      </td>
                      <td className="px-3 py-3">
                        <ul className="space-y-1 text-xs text-slate-700">
                          {la.entries.map((entry) => (
                            <li key={entry._id} className="flex flex-wrap items-center gap-1.5">
                              <span className="font-medium">
                                {entry.strandName || 'General'}
                              </span>
                              <span className="text-slate-400">({entry.assessmentType})</span>
                              <Badge className={`px-1.5 py-0 text-[10px] ${RUBRIC_BADGE_STYLES[entry.rubric]}`}>
                                {entry.rubric}
                              </Badge>
                              {entry.scorePercentage !== null && (
                                <span className="text-slate-500">{entry.scorePercentage}%</span>
                              )}
                            </li>
                          ))}
                        </ul>
                      </td>
                      <td className="px-3 py-3 text-center">
                        <Badge className={RUBRIC_BADGE_STYLES[la.overallRubric]}>
                          {la.overallRubric}
                        </Badge>
                        <p className="mt-1 text-[11px] text-slate-600">{la.overallRubricLabel}</p>
                      </td>
                      <td className="px-3 py-3 text-xs text-slate-700">
                        {la.teacherRemarks || '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Rubric Key Legend */}
        <section className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="mb-2 text-[11px] font-bold tracking-wider text-slate-600 uppercase">
            CBE Performance Rubric Key
          </p>
          <div className="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
            {CBE_RUBRICS.map((code) => (
              <div key={code} className="flex items-center gap-1.5">
                <Badge className={RUBRIC_BADGE_STYLES[code]}>{code}</Badge>
                <span className="text-slate-700">{RUBRIC_LABELS[code]}</span>
              </div>
            ))}
          </div>
        </section>

        {/* Remarks & Signatures */}
        <section className="grid gap-4 border-t border-slate-200 pt-4 text-sm sm:grid-cols-2">
          <div className="space-y-1 rounded-lg border border-slate-200 p-3">
            <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Class Teacher’s Remark
            </p>
            <p className="min-h-10 text-slate-800">{termReport?.classTeacherRemark || '—'}</p>
            <p className="pt-2 text-xs text-slate-400">
              {classTeacher ? `${classTeacher.firstName} ${classTeacher.lastName}` : 'Signature: ________________'}
            </p>
          </div>
          <div className="space-y-1 rounded-lg border border-slate-200 p-3">
            <p className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
              Head of Institution’s Remark
            </p>
            <p className="min-h-10 text-slate-800">{termReport?.headTeacherRemark || '—'}</p>
            <p className="pt-2 text-xs text-slate-400">Signature &amp; Stamp: ________________</p>
          </div>
        </section>

        <footer className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-xs text-slate-500">
          <span>
            Next Term Opens:{' '}
            <strong className="text-slate-900">
              {termReport?.nextTermOpensOn ? formatDate(termReport.nextTermOpensOn) : 'To be communicated'}
            </strong>
          </span>
          <span>Kenya CBE Progress Report · Generated by MsingiPoaOS</span>
        </footer>
      </article>

      {canEditRemarks && (
        <RemarksEditor
          key={`${report.academicYear._id}-${report.termName}-${termReport?.updatedAt ?? 'new'}`}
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
