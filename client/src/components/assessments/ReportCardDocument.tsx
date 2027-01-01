'use client';

import Image from 'next/image';
import { CalendarCheck2, GraduationCap } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { formatDate } from '@/lib/format';
import {
  CBE_RUBRICS,
  CURRICULUM_LEVEL_LABELS,
  RUBRIC_LABELS,
  type ReportCardResponse,
} from '@/types';
import { RUBRIC_BADGE_STYLES } from './rubricStyles';

const isSafeHttpUrl = (url?: string) => Boolean(url && /^https?:\/\//i.test(url.trim()));

export function ReportCardDocument({ report }: { report: ReportCardResponse }) {
  const { school, academicYear, student, termReport, learningAreas, summary, attendanceSummary } = report;
  const studentName = [student.firstName, student.middleName, student.lastName]
    .filter(Boolean)
    .join(' ');
  const classTeacher = student.currentStreamId?.classTeacherId;
  const showLogo = isSafeHttpUrl(school?.logoUrl);

  return (
    <article className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-xs sm:p-8 print:rounded-none print:border-0 print:p-0 print:shadow-none">
      {/* School Header */}
      <header className="flex flex-col items-center gap-2 border-b-2 border-[#0F172A] pb-4 text-center sm:flex-row sm:justify-between sm:text-left">
        <div className="flex items-center gap-3">
          {showLogo ? (
            <Image
              src={school.logoUrl!}
              alt={school.name}
              width={56}
              height={56}
              unoptimized
              className="size-14 shrink-0 rounded-xl border border-slate-200 object-cover"
            />
          ) : (
            <span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-[#0F172A] text-emerald-400">
              <GraduationCap className="size-8" />
            </span>
          )}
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
      <section className="report-avoid-break grid grid-cols-2 gap-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 text-sm sm:grid-cols-4">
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
                    <td className="px-3 py-2.5">
                      <p className="font-semibold text-slate-900">{la.learningArea.name}</p>
                      <p className="font-mono text-[11px] text-slate-500">{la.learningArea.code}</p>
                    </td>
                    <td className="px-3 py-2.5">
                      <ul className="space-y-1 text-xs text-slate-700">
                        {la.entries.map((entry) => (
                          <li key={entry._id} className="flex flex-wrap items-center gap-1.5">
                            <span className="font-medium">
                              {entry.strandName || 'General'}
                              {entry.subStrandName ? ` › ${entry.subStrandName}` : ''}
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
                    <td className="px-3 py-2.5 text-center">
                      <Badge className={RUBRIC_BADGE_STYLES[la.overallRubric]}>
                        {la.overallRubric}
                      </Badge>
                      <p className="mt-1 text-[11px] font-medium text-slate-700">
                        {la.averagePoints} pts
                        {la.averageScorePercentage !== null ? ` · Avg ${la.averageScorePercentage}%` : ''}
                      </p>
                      <p className="text-[10px] text-slate-500">{la.overallRubricLabel}</p>
                    </td>
                    <td className="px-3 py-2.5 text-xs text-slate-700">
                      {la.teacherRemarks || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Term Attendance Summary */}
      {attendanceSummary && (
        <section className="report-avoid-break rounded-lg border border-slate-200 bg-slate-50/70 p-3">
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-slate-600 uppercase">
            <CalendarCheck2 className="size-3.5 text-emerald-600" /> Term Attendance Summary (Daily Roll Call)
          </p>
          <div className="grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-5">
            <div className="rounded-md border border-slate-200 bg-white py-2">
              <p className="text-[10px] text-slate-500 uppercase">Days Present</p>
              <p className="font-bold text-emerald-700">{attendanceSummary.present}</p>
            </div>
            <div className="rounded-md border border-slate-200 bg-white py-2">
              <p className="text-[10px] text-slate-500 uppercase">Days Absent</p>
              <p className="font-bold text-red-600">{attendanceSummary.absent}</p>
            </div>
            <div className="rounded-md border border-slate-200 bg-white py-2">
              <p className="text-[10px] text-slate-500 uppercase">Days Late</p>
              <p className="font-bold text-amber-700">{attendanceSummary.late}</p>
            </div>
            <div className="rounded-md border border-slate-200 bg-white py-2">
              <p className="text-[10px] text-slate-500 uppercase">Excused</p>
              <p className="font-bold text-slate-700">{attendanceSummary.excused}</p>
            </div>
            <div className="col-span-2 rounded-md border border-emerald-200 bg-emerald-50/70 py-2 sm:col-span-1">
              <p className="text-[10px] text-emerald-800 uppercase">Attendance Rate</p>
              <p className="font-bold text-emerald-900">
                {attendanceSummary.attendanceRate !== null ? `${attendanceSummary.attendanceRate}%` : '—'}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* Rubric Key Legend */}
      <section className="report-avoid-break rounded-lg border border-slate-200 bg-slate-50 p-3">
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
      <section className="report-avoid-break grid gap-4 border-t border-slate-200 pt-4 text-sm sm:grid-cols-2">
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

      <footer className="report-avoid-break flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-xs text-slate-500">
        <span>
          Next Term Opens:{' '}
          <strong className="text-slate-900">
            {termReport?.nextTermOpensOn ? formatDate(termReport.nextTermOpensOn) : 'To be communicated'}
          </strong>
        </span>
        <span>Kenya CBE Progress Report · Generated by MsingiPoaOS</span>
      </footer>
    </article>
  );
}
