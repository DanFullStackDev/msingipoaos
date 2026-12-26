'use client';

import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ErrorAlert, FieldError, SimpleSelect } from '@/components/academics/shared';
import { getErrorMessage, studentsApi } from '@/lib/api';
import { toInputDate } from '@/lib/format';
import {
  BOARDING_LABELS,
  BOARDING_STATUSES,
  GENDER_LABELS,
  GENDERS,
  STUDENT_STATUSES,
  STUDENT_STATUS_LABELS,
  type BoardingStatus,
  type Gender,
  type Grade,
  type Stream,
  type Student,
  type StudentStatus,
} from '@/types';

export function EditStudentDialog({
  open,
  onOpenChange,
  student,
  grades,
  streams,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  student: Student;
  grades: Grade[];
  streams: Stream[];
  onSaved: (updated: Student) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        {open && (
          <EditStudentForm
            student={student}
            grades={grades}
            streams={streams}
            onClose={() => onOpenChange(false)}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function EditStudentForm({
  student,
  grades,
  streams,
  onClose,
  onSaved,
}: {
  student: Student;
  grades: Grade[];
  streams: Stream[];
  onClose: () => void;
  onSaved: (updated: Student) => void;
}) {
  const [admissionNumber, setAdmissionNumber] = useState(student.admissionNumber);
  const [upi, setUpi] = useState(student.upi ?? '');
  const [birthCertificateNumber, setBirthCertificateNumber] = useState(student.birthCertificateNumber ?? '');
  const [firstName, setFirstName] = useState(student.firstName);
  const [middleName, setMiddleName] = useState(student.middleName ?? '');
  const [lastName, setLastName] = useState(student.lastName);
  const [gender, setGender] = useState<string>(student.gender);
  const [dateOfBirth, setDateOfBirth] = useState(toInputDate(student.dateOfBirth));
  const [gradeId, setGradeId] = useState(student.currentGradeId?._id ?? '');
  const [streamId, setStreamId] = useState(student.currentStreamId?._id ?? '');
  const [boardingStatus, setBoardingStatus] = useState<string>(student.boardingStatus);
  const [status, setStatus] = useState<string>(student.status);
  const [medicalNotes, setMedicalNotes] = useState(student.medicalNotes ?? '');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const filteredStreams = gradeId ? streams.filter((s) => s.gradeId === gradeId) : [];

  function handleGradeChange(nextGradeId: string) {
    setGradeId(nextGradeId);
    setStreamId('');
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);

    const next: Record<string, string> = {};
    if (!admissionNumber.trim()) next.admissionNumber = 'Admission number is required';
    if (!firstName.trim()) next.firstName = 'First name is required';
    if (!lastName.trim()) next.lastName = 'Last name is required';
    if (!dateOfBirth) next.dateOfBirth = 'Date of birth is required';
    if (!gradeId) next.gradeId = 'Select a grade';
    if (!streamId) next.streamId = 'Select a stream';
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    try {
      const updated = await studentsApi.update(student._id, {
        admissionNumber: admissionNumber.trim().toUpperCase(),
        upi: upi.trim() ? upi.trim().toUpperCase() : null,
        birthCertificateNumber: birthCertificateNumber.trim() || null,
        firstName: firstName.trim(),
        middleName: middleName.trim() || null,
        lastName: lastName.trim(),
        gender: gender as Gender,
        dateOfBirth,
        currentGradeId: gradeId,
        currentStreamId: streamId,
        boardingStatus: boardingStatus as BoardingStatus,
        status: status as StudentStatus,
        medicalNotes: medicalNotes.trim() || null,
      });
      onSaved(updated);
      onClose();
    } catch (err) {
      setServerError(getErrorMessage(err));
      setSaving(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="text-lg">Edit learner profile</DialogTitle>
        <DialogDescription>
          Update bio/NEMIS info, stream placement, medical notes, or enrolment status.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <ErrorAlert message={serverError} />

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="edit-adm">Admission No</Label>
            <Input
              id="edit-adm"
              value={admissionNumber}
              onChange={(e) => setAdmissionNumber(e.target.value.toUpperCase())}
              className="h-10 font-mono uppercase"
            />
            <FieldError message={errors.admissionNumber} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-upi">NEMIS UPI</Label>
            <Input
              id="edit-upi"
              value={upi}
              onChange={(e) => setUpi(e.target.value.toUpperCase())}
              className="h-10 font-mono uppercase"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-bcert">Birth Cert No</Label>
            <Input
              id="edit-bcert"
              value={birthCertificateNumber}
              onChange={(e) => setBirthCertificateNumber(e.target.value)}
              className="h-10"
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="edit-first">First name</Label>
            <Input id="edit-first" value={firstName} onChange={(e) => setFirstName(e.target.value)} className="h-10" />
            <FieldError message={errors.firstName} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-middle">Middle name</Label>
            <Input id="edit-middle" value={middleName} onChange={(e) => setMiddleName(e.target.value)} className="h-10" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-last">Last name</Label>
            <Input id="edit-last" value={lastName} onChange={(e) => setLastName(e.target.value)} className="h-10" />
            <FieldError message={errors.lastName} />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="edit-gender">Gender</Label>
            <SimpleSelect
              id="edit-gender"
              value={gender}
              onValueChange={setGender}
              options={GENDERS.map((g) => ({ value: g, label: GENDER_LABELS[g] }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-dob">Date of birth</Label>
            <Input id="edit-dob" type="date" value={dateOfBirth} onChange={(e) => setDateOfBirth(e.target.value)} className="h-10" />
            <FieldError message={errors.dateOfBirth} />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="edit-grade">Grade</Label>
            <SimpleSelect
              id="edit-grade"
              value={gradeId}
              onValueChange={handleGradeChange}
              options={grades.map((g) => ({ value: g._id, label: g.name }))}
            />
            <FieldError message={errors.gradeId} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-stream">Stream</Label>
            <SimpleSelect
              id="edit-stream"
              value={streamId}
              onValueChange={setStreamId}
              disabled={!gradeId}
              placeholder="Select stream"
              options={filteredStreams.map((s) => ({ value: s._id, label: s.name }))}
            />
            <FieldError message={errors.streamId} />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="edit-boarding">Boarding status</Label>
            <SimpleSelect
              id="edit-boarding"
              value={boardingStatus}
              onValueChange={setBoardingStatus}
              options={BOARDING_STATUSES.map((b) => ({ value: b, label: BOARDING_LABELS[b] }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-status">Status</Label>
            <SimpleSelect
              id="edit-status"
              value={status}
              onValueChange={setStatus}
              options={STUDENT_STATUSES.map((s) => ({ value: s, label: STUDENT_STATUS_LABELS[s] }))}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-medical">Medical notes</Label>
          <Textarea
            id="edit-medical"
            value={medicalNotes}
            onChange={(e) => setMedicalNotes(e.target.value)}
            className="min-h-16 text-sm"
          />
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            {saving ? 'Saving…' : 'Save changes'}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
