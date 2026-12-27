'use client';

import { useState } from 'react';
import axios from 'axios';
import { AlertTriangle, Check, Loader2, Search, UserCheck, UserPlus } from 'lucide-react';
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
import {
  BOARDING_LABELS,
  BOARDING_STATUSES,
  GENDER_LABELS,
  GENDERS,
  GUARDIAN_RELATIONSHIPS,
  RELATIONSHIP_LABELS,
  type AdmitStudentResponse,
  type BoardingStatus,
  type Gender,
  type Grade,
  type GuardianRelationship,
  type ParentOption,
  type PhoneMatchCandidate,
  type Stream,
} from '@/types';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AdmitStudentDialog({
  open,
  onOpenChange,
  grades,
  streams,
  onAdmitted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  grades: Grade[];
  streams: Stream[];
  onAdmitted: (res: AdmitStudentResponse, message: string) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
        {open && (
          <AdmitStudentForm
            grades={grades}
            streams={streams}
            onClose={() => onOpenChange(false)}
            onAdmitted={onAdmitted}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function AdmitStudentForm({
  grades,
  streams,
  onClose,
  onAdmitted,
}: {
  grades: Grade[];
  streams: Stream[];
  onClose: () => void;
  onAdmitted: (res: AdmitStudentResponse, message: string) => void;
}) {
  // Learner fields
  const [admissionNumber, setAdmissionNumber] = useState('');
  const [upi, setUpi] = useState('');
  const [birthCertificateNumber, setBirthCertificateNumber] = useState('');
  const [firstName, setFirstName] = useState('');
  const [middleName, setMiddleName] = useState('');
  const [lastName, setLastName] = useState('');
  const [gender, setGender] = useState<string>('MALE');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [gradeId, setGradeId] = useState('');
  const [streamId, setStreamId] = useState('');
  const [boardingStatus, setBoardingStatus] = useState<string>('DAY');
  const [medicalNotes, setMedicalNotes] = useState('');

  // Guardian fields
  const [guardianMode, setGuardianMode] = useState<'NEW' | 'EXISTING'>('NEW');
  const [relationship, setRelationship] = useState<string>('MOTHER');

  // New parent fields
  const [gFirstName, setGFirstName] = useState('');
  const [gLastName, setGLastName] = useState('');
  const [gEmail, setGEmail] = useState('');
  const [gPhone, setGPhone] = useState('');
  const [gPassword, setGPassword] = useState('');

  // Existing parent search fields
  const [parentQuery, setParentQuery] = useState('');
  const [parentResults, setParentResults] = useState<ParentOption[] | null>(null);
  const [searchingParents, setSearchingParents] = useState(false);
  const [selectedParentId, setSelectedParentId] = useState('');

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [phoneMatchCandidate, setPhoneMatchCandidate] = useState<PhoneMatchCandidate | null>(null);
  const [saving, setSaving] = useState(false);

  const filteredStreams = gradeId ? streams.filter((s) => s.gradeId === gradeId) : [];

  function handleGradeChange(nextGradeId: string) {
    setGradeId(nextGradeId);
    setStreamId('');
  }

  async function searchParents(query = parentQuery) {
    setSearchingParents(true);
    setServerError(null);
    try {
      const results = await studentsApi.listParents(query.trim() || undefined);
      setParentResults(results);
    } catch (err) {
      setServerError(getErrorMessage(err));
    } finally {
      setSearchingParents(false);
    }
  }

  function switchGuardianMode(mode: 'NEW' | 'EXISTING') {
    setGuardianMode(mode);
    setErrors((prev) => {
      const copy = { ...prev };
      delete copy.parentUserId;
      delete copy.gFirstName;
      delete copy.gLastName;
      delete copy.gEmail;
      delete copy.gPhone;
      delete copy.gPassword;
      return copy;
    });
    if (mode === 'EXISTING' && parentResults === null) {
      void searchParents('');
    }
  }

  async function submitAdmission(overrideParentUserId?: string) {
    setServerError(null);
    setPhoneMatchCandidate(null);
    setSaving(true);
    try {
      const guardianPayload = overrideParentUserId
        ? {
            mode: 'EXISTING' as const,
            parentUserId: overrideParentUserId,
            relationship: relationship as GuardianRelationship,
          }
        : guardianMode === 'EXISTING'
          ? {
              mode: 'EXISTING' as const,
              parentUserId: selectedParentId,
              relationship: relationship as GuardianRelationship,
            }
          : {
              mode: 'NEW' as const,
              firstName: gFirstName.trim(),
              lastName: gLastName.trim(),
              email: gEmail.trim().toLowerCase(),
              phone: gPhone.trim(),
              password: gPassword || undefined,
              relationship: relationship as GuardianRelationship,
            };

      const res = await studentsApi.admit({
        admissionNumber: admissionNumber.trim().toUpperCase(),
        upi: upi.trim() ? upi.trim().toUpperCase() : undefined,
        birthCertificateNumber: birthCertificateNumber.trim() || undefined,
        firstName: firstName.trim(),
        middleName: middleName.trim() || undefined,
        lastName: lastName.trim(),
        gender: gender as Gender,
        dateOfBirth,
        currentGradeId: gradeId,
        currentStreamId: streamId,
        boardingStatus: boardingStatus as BoardingStatus,
        medicalNotes: medicalNotes.trim() || undefined,
        guardian: guardianPayload,
      });
      onAdmitted(res.data, res.message);
      onClose();
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        const body = err.response.data as
          | { code?: string; candidateParent?: PhoneMatchCandidate; message?: string }
          | undefined;
        if (body?.code === 'PHONE_MATCH_FOUND' && body.candidateParent) {
          setPhoneMatchCandidate(body.candidateParent);
          setSaving(false);
          return;
        }
      }
      setServerError(getErrorMessage(err));
      setSaving(false);
    }
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);
    setPhoneMatchCandidate(null);

    const next: Record<string, string> = {};
    if (!admissionNumber.trim()) next.admissionNumber = 'Admission number is required';
    if (!firstName.trim()) next.firstName = 'First name is required';
    if (!lastName.trim()) next.lastName = 'Last name is required';
    if (!dateOfBirth) next.dateOfBirth = 'Date of birth is required';
    if (!gradeId) next.gradeId = 'Select a grade';
    if (!streamId) next.streamId = 'Select a stream';

    if (guardianMode === 'EXISTING') {
      if (!selectedParentId) next.parentUserId = 'Select an existing parent account';
    } else {
      if (!gFirstName.trim()) next.gFirstName = 'Guardian first name is required';
      if (!gLastName.trim()) next.gLastName = 'Guardian last name is required';
      if (!gEmail.trim() || !EMAIL_RE.test(gEmail.trim())) {
        next.gEmail = 'Enter a valid guardian email';
      }
      if (!gPhone.trim()) next.gPhone = 'Guardian phone is required';
      if (gPassword && gPassword.length < 8) {
        next.gPassword = 'Password must be at least 8 characters';
      }
    }

    setErrors(next);
    if (Object.keys(next).length) return;

    await submitAdmission();
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="text-lg">Admit new student</DialogTitle>
        <DialogDescription>
          Register learner &amp; NEMIS details and link them to a parent or guardian account.
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={onSubmit} className="space-y-6" noValidate>
        <ErrorAlert message={serverError} />

        {phoneMatchCandidate && (
          <div
            role="alert"
            className="space-y-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
          >
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-600" />
              <div className="space-y-1">
                <p className="font-semibold">Existing parent with matching phone found</p>
                <p className="text-xs text-amber-900">
                  <strong>
                    {phoneMatchCandidate.firstName} {phoneMatchCandidate.lastName}
                  </strong>{' '}
                  ({phoneMatchCandidate.email} · {phoneMatchCandidate.phone}) already uses this phone number in your school.
                  To protect family records, sibling linking by phone requires your confirmation.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pl-7">
              <Button
                type="button"
                size="sm"
                className="bg-emerald-600 text-white hover:bg-emerald-700"
                disabled={saving}
                onClick={() => void submitAdmission(phoneMatchCandidate._id)}
              >
                {saving && <Loader2 className="size-3.5 animate-spin" />}
                Confirm &amp; Link to {phoneMatchCandidate.firstName} {phoneMatchCandidate.lastName}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={saving}
                onClick={() => setPhoneMatchCandidate(null)}
              >
                Change Phone Number
              </Button>
            </div>
          </div>
        )}

        {/* Section 1 — Learner & NEMIS Details */}
        <fieldset className="space-y-3.5 rounded-lg border border-slate-200 p-4">
          <legend className="px-1 text-xs font-semibold tracking-wide text-slate-600 uppercase">
            1. Learner &amp; NEMIS Details
          </legend>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="adm-no">Admission No *</Label>
              <Input
                id="adm-no"
                value={admissionNumber}
                onChange={(e) => setAdmissionNumber(e.target.value.toUpperCase())}
                placeholder="ADM-2026-001"
                className="h-10 font-mono uppercase"
              />
              <FieldError message={errors.admissionNumber} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adm-upi">NEMIS UPI (optional)</Label>
              <Input
                id="adm-upi"
                value={upi}
                onChange={(e) => setUpi(e.target.value.toUpperCase())}
                placeholder="e.g. A12B3C"
                className="h-10 font-mono uppercase"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adm-birthcert">Birth Cert No (optional)</Label>
              <Input
                id="adm-birthcert"
                value={birthCertificateNumber}
                onChange={(e) => setBirthCertificateNumber(e.target.value)}
                className="h-10"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="adm-first">First name *</Label>
              <Input
                id="adm-first"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                className="h-10"
              />
              <FieldError message={errors.firstName} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adm-middle">Middle name</Label>
              <Input
                id="adm-middle"
                value={middleName}
                onChange={(e) => setMiddleName(e.target.value)}
                className="h-10"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adm-last">Last name *</Label>
              <Input
                id="adm-last"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                className="h-10"
              />
              <FieldError message={errors.lastName} />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="adm-gender">Gender *</Label>
              <SimpleSelect
                id="adm-gender"
                value={gender}
                onValueChange={setGender}
                options={GENDERS.map((g) => ({ value: g, label: GENDER_LABELS[g] }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adm-dob">Date of birth *</Label>
              <Input
                id="adm-dob"
                type="date"
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className="h-10"
              />
              <FieldError message={errors.dateOfBirth} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adm-boarding">Boarding status</Label>
              <SimpleSelect
                id="adm-boarding"
                value={boardingStatus}
                onValueChange={setBoardingStatus}
                options={BOARDING_STATUSES.map((b) => ({ value: b, label: BOARDING_LABELS[b] }))}
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="adm-grade">Grade *</Label>
              <SimpleSelect
                id="adm-grade"
                value={gradeId}
                onValueChange={handleGradeChange}
                placeholder="Select grade"
                options={grades.map((g) => ({ value: g._id, label: g.name }))}
              />
              <FieldError message={errors.gradeId} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adm-stream">Stream *</Label>
              <SimpleSelect
                id="adm-stream"
                value={streamId}
                onValueChange={setStreamId}
                disabled={!gradeId}
                placeholder={gradeId ? 'Select stream' : 'Choose grade first'}
                options={filteredStreams.map((s) => ({ value: s._id, label: s.name }))}
              />
              <FieldError message={errors.streamId} />
              {gradeId && filteredStreams.length === 0 && (
                <p className="text-xs text-amber-600">Add a stream for this grade in Academics first.</p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="adm-medical">Medical notes (optional)</Label>
            <Textarea
              id="adm-medical"
              value={medicalNotes}
              onChange={(e) => setMedicalNotes(e.target.value)}
              placeholder="Allergies, asthma, medication, or special care instructions…"
              className="min-h-16 text-sm"
            />
          </div>
        </fieldset>

        {/* Section 2 — Guardian Details & Sibling Linking */}
        <fieldset className="space-y-3.5 rounded-lg border border-slate-200 p-4">
          <legend className="px-1 text-xs font-semibold tracking-wide text-slate-600 uppercase">
            2. Parent / Guardian Details
          </legend>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => switchGuardianMode('NEW')}
              className={`flex h-10 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors ${
                guardianMode === 'NEW'
                  ? 'border-[#0F172A] bg-[#0F172A] text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <UserPlus className="size-4" /> Create New Parent Account
            </button>
            <button
              type="button"
              onClick={() => switchGuardianMode('EXISTING')}
              className={`flex h-10 items-center justify-center gap-2 rounded-lg border px-3 text-sm font-medium transition-colors ${
                guardianMode === 'EXISTING'
                  ? 'border-[#0F172A] bg-[#0F172A] text-white'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              <UserCheck className="size-4" /> Link Existing Parent (Sibling)
            </button>
          </div>

          <div className="space-y-1.5 sm:max-w-xs">
            <Label htmlFor="adm-rel">Relationship *</Label>
            <SimpleSelect
              id="adm-rel"
              value={relationship}
              onValueChange={setRelationship}
              options={GUARDIAN_RELATIONSHIPS.map((r) => ({ value: r, label: RELATIONSHIP_LABELS[r] }))}
            />
          </div>

          {guardianMode === 'NEW' ? (
            <div className="space-y-3">
              <p className="text-xs text-slate-500">
                Matching an existing parent by email links automatically. If only the phone number matches,
                you will be asked to confirm before linking.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="g-first">First name *</Label>
                  <Input
                    id="g-first"
                    value={gFirstName}
                    onChange={(e) => setGFirstName(e.target.value)}
                    className="h-10"
                  />
                  <FieldError message={errors.gFirstName} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="g-last">Last name *</Label>
                  <Input
                    id="g-last"
                    value={gLastName}
                    onChange={(e) => setGLastName(e.target.value)}
                    className="h-10"
                  />
                  <FieldError message={errors.gLastName} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="g-email">Email *</Label>
                  <Input
                    id="g-email"
                    type="email"
                    value={gEmail}
                    onChange={(e) => setGEmail(e.target.value)}
                    placeholder="parent@example.com"
                    className="h-10"
                  />
                  <FieldError message={errors.gEmail} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="g-phone">Phone *</Label>
                  <Input
                    id="g-phone"
                    value={gPhone}
                    onChange={(e) => setGPhone(e.target.value)}
                    placeholder="07XX XXX XXX"
                    className="h-10"
                  />
                  <FieldError message={errors.gPhone} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="g-password">Temporary password (optional)</Label>
                <Input
                  id="g-password"
                  type="password"
                  autoComplete="new-password"
                  value={gPassword}
                  onChange={(e) => setGPassword(e.target.value)}
                  placeholder="Leave blank to auto-generate one"
                  className="h-10"
                />
                <FieldError message={errors.gPassword} />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
                  <Input
                    value={parentQuery}
                    onChange={(e) => setParentQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void searchParents();
                      }
                    }}
                    placeholder="Search parent by name, email, or phone…"
                    className="h-10 pl-9"
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  className="h-10"
                  disabled={searchingParents}
                  onClick={() => void searchParents()}
                >
                  {searchingParents && <Loader2 className="size-4 animate-spin" />}
                  Search
                </Button>
              </div>

              <FieldError message={errors.parentUserId} />

              {searchingParents && !parentResults ? (
                <div className="flex items-center justify-center gap-2 py-6 text-sm text-slate-500">
                  <Loader2 className="size-4 animate-spin" /> Loading parents…
                </div>
              ) : parentResults && parentResults.length === 0 ? (
                <p className="rounded-lg border border-dashed border-slate-200 py-6 text-center text-sm text-slate-500">
                  No matching parent accounts found in this school.
                </p>
              ) : (
                <ul className="max-h-52 space-y-2 overflow-y-auto">
                  {parentResults?.map((parent) => {
                    const selected = selectedParentId === parent._id;
                    return (
                      <li key={parent._id}>
                        <button
                          type="button"
                          onClick={() => setSelectedParentId(parent._id)}
                          className={`flex w-full items-start gap-3 rounded-lg border p-3 text-left transition-colors ${
                            selected
                              ? 'border-emerald-500 bg-emerald-50/70'
                              : 'border-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <p className="font-medium text-slate-900">
                              {parent.firstName} {parent.lastName}
                            </p>
                            <p className="text-xs text-slate-500">
                              {parent.email}
                              {parent.phone ? ` · ${parent.phone}` : ''}
                            </p>
                            {parent.children.length > 0 && (
                              <p className="mt-1 text-xs text-emerald-700">
                                Children: {parent.children.map((c) => `${c.fullName} (${c.admissionNumber})`).join(', ')}
                              </p>
                            )}
                          </div>
                          {selected && <Check className="mt-0.5 size-4 shrink-0 text-emerald-600" />}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
        </fieldset>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            {saving ? 'Admitting…' : 'Admit student'}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
