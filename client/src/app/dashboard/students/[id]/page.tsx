'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  FileText,
  Loader2,
  Mail,
  Pencil,
  Phone,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ErrorAlert } from '@/components/academics/shared';
import { LearnerStatementDialog } from '@/components/finance/LearnerStatementDialog';
import { EditStudentDialog } from '@/components/students/EditStudentDialog';
import { useAsync } from '@/hooks/useAsync';
import { academicsApi, studentsApi } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useAuthStore } from '@/store/authStore';
import {
  BOARDING_LABELS,
  CURRICULUM_LEVEL_LABELS,
  GENDER_LABELS,
  RELATIONSHIP_LABELS,
  STAFF_ROLES,
  STUDENT_STATUS_LABELS,
  type StudentStatus,
} from '@/types';

const STATUS_BADGE: Record<StudentStatus, string> = {
  ACTIVE: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  GRADUATED: 'bg-slate-100 text-slate-700 ring-1 ring-slate-200',
  TRANSFERRED: 'bg-amber-50 text-amber-700 ring-1 ring-amber-200',
  SUSPENDED: 'bg-red-50 text-red-700 ring-1 ring-red-200',
};

function DetailItem({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="space-y-0.5">
      <dt className="text-xs font-medium tracking-wide text-slate-500 uppercase">{label}</dt>
      <dd className={`text-sm font-medium text-slate-900 ${mono ? 'font-mono' : ''}`}>{value}</dd>
    </div>
  );
}

function StudentProfileContent() {
  const params = useParams<{ id: string }>();
  const studentId = params?.id ?? '';
  const router = useRouter();
  const token = useAuthStore((s) => s.token);
  const role = useAuthStore((s) => s.user?.role);
  const canAccess = Boolean(token && role && STAFF_ROLES.includes(role) && studentId);

  const [editOpen, setEditOpen] = useState(false);
  const [statementOpen, setStatementOpen] = useState(false);

  useEffect(() => {
    if (role && !STAFF_ROLES.includes(role)) {
      router.replace('/dashboard');
    }
  }, [role, router]);

  const fetcher = useCallback(async () => {
    const [profile, grades, streams] = await Promise.all([
      studentsApi.get(studentId),
      academicsApi.listGrades(),
      academicsApi.listStreams(),
    ]);
    return { ...profile, grades, streams };
  }, [studentId]);

  const { data, loading, error, setData } = useAsync(fetcher, canAccess);

  if (!role || !STAFF_ROLES.includes(role)) return null;
  const canWrite = role === 'SCHOOL_ADMIN' || role === 'DEPUTY_HEAD';
  const canViewFinance = role === 'SCHOOL_ADMIN' || role === 'BURSAR';

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500">
        <Loader2 className="size-4 animate-spin" /> Loading learner profile…
      </div>
    );
  }

  if (error || !data?.student) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/dashboard/students" />}>
          <ArrowLeft className="size-4" /> Back to Students
        </Button>
        <ErrorAlert message={error ?? 'Student not found.'} />
      </div>
    );
  }

  const { student, siblings, grades, streams } = data;
  const name = [student.firstName, student.middleName, student.lastName].filter(Boolean).join(' ');
  const initials = `${student.firstName[0] ?? ''}${student.lastName[0] ?? ''}`.toUpperCase();

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button variant="ghost" size="sm" nativeButton={false} render={<Link href="/dashboard/students" />}>
          <ArrowLeft className="size-4" /> Back to Students
        </Button>
        <div className="flex flex-wrap gap-2">
          {canViewFinance && (
            <Button variant="outline" className="h-9 bg-white" onClick={() => setStatementOpen(true)}>
              <FileText className="size-4 text-primary" /> Fee Statement
            </Button>
          )}
          {canWrite && (
            <Button className="h-9 font-semibold" onClick={() => setEditOpen(true)}>
              <Pencil className="size-4" /> Edit Profile
            </Button>
          )}
        </div>
      </div>

      {/* Header Card */}
      <Card className="bg-white p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-[#0F172A] text-xl font-semibold text-white">
            {initials}
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-semibold tracking-tight text-slate-900">{name}</h2>
              <Badge className={STATUS_BADGE[student.status]}>
                {STUDENT_STATUS_LABELS[student.status]}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
              <Badge variant="outline" className="font-mono text-xs">
                ADM: {student.admissionNumber}
              </Badge>
              {student.upi && (
                <Badge variant="outline" className="font-mono text-xs">
                  UPI: {student.upi}
                </Badge>
              )}
              <Badge variant="secondary">
                {student.currentGradeId?.name} {student.currentStreamId?.name}
                {student.currentGradeId?.level
                  ? ` · ${CURRICULUM_LEVEL_LABELS[student.currentGradeId.level]}`
                  : ''}
              </Badge>
              <Badge variant="secondary">{BOARDING_LABELS[student.boardingStatus]}</Badge>
            </div>
          </div>
        </div>
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Learner & NEMIS details */}
        <Card className="bg-white lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Learner &amp; NEMIS Details</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="grid gap-4 sm:grid-cols-2">
              <DetailItem label="Admission Number" value={student.admissionNumber} mono />
              <DetailItem label="NEMIS UPI" value={student.upi || 'Not provided'} mono={!!student.upi} />
              <DetailItem label="Date of Birth" value={formatDate(student.dateOfBirth)} />
              <DetailItem label="Gender" value={GENDER_LABELS[student.gender]} />
              <DetailItem
                label="Birth Certificate No"
                value={
                  student.piiRestricted
                    ? 'Restricted to administration & assigned teachers'
                    : student.birthCertificateNumber || 'Not provided'
                }
              />
              <DetailItem label="Admission Date" value={formatDate(student.admissionDate)} />
              <DetailItem label="Boarding Status" value={BOARDING_LABELS[student.boardingStatus]} />
              <DetailItem
                label="Placement"
                value={`${student.currentGradeId?.name ?? ''} ${student.currentStreamId?.name ?? ''}`.trim()}
              />
            </dl>
          </CardContent>
        </Card>

        {/* Medical Notes */}
        <Card className={student.medicalNotes ? 'border-amber-200 bg-amber-50/50' : 'bg-white'}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangle
                className={`size-4 ${student.medicalNotes ? 'text-amber-600' : 'text-slate-400'}`}
              />
              Medical Notes
            </CardTitle>
          </CardHeader>
          <CardContent>
            {student.piiRestricted ? (
              <p className="text-sm text-slate-500">
                Restricted to administration and assigned stream teachers.
              </p>
            ) : student.medicalNotes ? (
              <p className="whitespace-pre-line text-sm text-amber-950">{student.medicalNotes}</p>
            ) : (
              <p className="text-sm text-slate-500">No allergies or medical conditions recorded.</p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Guardians */}
        <Card className="bg-white">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="size-4 text-primary" />
              Parents &amp; Guardians
            </CardTitle>
          </CardHeader>
          <CardContent>
            {student.piiRestricted ? (
              <p className="text-sm text-slate-500">
                Guardian contact details are restricted to administration and assigned stream teachers.
              </p>
            ) : student.guardians.length === 0 ? (
              <p className="text-sm text-slate-500">No guardians linked yet.</p>
            ) : (
              <ul className="space-y-3">
                {student.guardians.map((g, idx) => {
                  const p = g.parentUserId;
                  return (
                    <li
                      key={p?._id ?? idx}
                      className="space-y-1.5 rounded-lg border border-slate-200 p-3.5"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-slate-900">
                          {p ? `${p.firstName} ${p.lastName}` : 'Unknown guardian'}
                        </span>
                        <Badge variant="secondary">{RELATIONSHIP_LABELS[g.relationship]}</Badge>
                        {g.isPrimary && (
                          <Badge className="bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">
                            Primary
                          </Badge>
                        )}
                      </div>
                      {p && (
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                          <span className="inline-flex items-center gap-1">
                            <Mail className="size-3.5 text-slate-400" /> {p.email}
                          </span>
                          {p.phone && (
                            <span className="inline-flex items-center gap-1">
                              <Phone className="size-3.5 text-slate-400" /> {p.phone}
                            </span>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>

        {/* Siblings */}
        <Card className="bg-white">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Users className="size-4 text-primary" />
              Linked Siblings ({siblings.length})
            </CardTitle>
          </CardHeader>
          <CardContent>
            {siblings.length === 0 ? (
              <p className="text-sm text-slate-500">No linked siblings in this school.</p>
            ) : (
              <ul className="space-y-2.5">
                {siblings.map((sib) => {
                  const sibName = [sib.firstName, sib.middleName, sib.lastName]
                    .filter(Boolean)
                    .join(' ');
                  return (
                    <li key={sib._id}>
                      <Link
                        href={`/dashboard/students/${sib._id}`}
                        className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 transition-colors hover:border-emerald-300 hover:bg-emerald-50/40"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-slate-900">{sibName}</p>
                          <p className="text-xs text-slate-500">
                            <span className="font-mono">{sib.admissionNumber}</span> ·{' '}
                            {sib.currentGradeId?.name} {sib.currentStreamId?.name}
                          </p>
                        </div>
                        <Badge className={STATUS_BADGE[sib.status]}>
                          {STUDENT_STATUS_LABELS[sib.status]}
                        </Badge>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>

      {canViewFinance && (
        <LearnerStatementDialog
          open={statementOpen}
          onOpenChange={setStatementOpen}
          studentId={student._id}
        />
      )}

      {canWrite && (
        <EditStudentDialog
          open={editOpen}
          onOpenChange={setEditOpen}
          student={student}
          grades={grades}
          streams={streams}
          onSaved={(updated) => setData((prev) => (prev ? { ...prev, student: updated } : prev))}
        />
      )}
    </div>
  );
}

export default function StudentProfilePage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500">
          <Loader2 className="size-4 animate-spin" /> Loading learner profile…
        </div>
      }
    >
      <StudentProfileContent />
    </Suspense>
  );
}
