'use client';

import { useState } from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';
import { z } from 'zod';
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
import { getErrorMessage, schoolsApi } from '@/lib/api';
import { LEVEL_LABELS, type OnboardSchoolPayload, type School, type SchoolLevel } from '@/types';

const LEVELS = Object.keys(LEVEL_LABELS) as SchoolLevel[];

const formSchema = z.object({
  name: z.string().trim().min(2, 'School name is required'),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{3,12}$/, 'Code must be 3–12 letters, numbers, - or _'),
  email: z.string().trim().email('Enter a valid school email').or(z.literal('')),
  phone: z.string().trim(),
  levelsOffered: z.array(z.enum(['PRE_PRIMARY', 'PRIMARY', 'JUNIOR_SCHOOL'])).min(1, 'Select at least one level'),
  adminFirstName: z.string().trim().min(1, 'First name is required'),
  adminLastName: z.string().trim().min(1, 'Last name is required'),
  adminEmail: z.string().trim().email('Enter a valid admin email'),
  adminPhone: z.string().trim(),
  adminPassword: z.string().min(8, 'Password must be at least 8 characters'),
});

type FormValues = z.input<typeof formSchema>;
type Errors = Partial<Record<keyof FormValues, string>>;

const empty: FormValues = {
  name: '',
  code: '',
  email: '',
  phone: '',
  levelsOffered: [],
  adminFirstName: '',
  adminLastName: '',
  adminEmail: '',
  adminPhone: '',
  adminPassword: '',
};

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}

export function OnboardSchoolDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (school: School) => void;
}) {
  const [values, setValues] = useState<FormValues>(empty);
  const [errors, setErrors] = useState<Errors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  function toggleLevel(level: SchoolLevel) {
    set(
      'levelsOffered',
      values.levelsOffered.includes(level)
        ? values.levelsOffered.filter((l) => l !== level)
        : [...values.levelsOffered, level],
    );
  }

  function handleOpenChange(next: boolean) {
    if (submitting) return;
    if (!next) {
      setValues(empty);
      setErrors({});
      setServerError(null);
    }
    onOpenChange(next);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);

    const parsed = formSchema.safeParse(values);
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors as Record<string, string[] | undefined>;
      const next: Errors = {};
      for (const [k, v] of Object.entries(flat)) next[k as keyof FormValues] = v?.[0];
      setErrors(next);
      return;
    }
    setErrors({});

    const d = parsed.data;
    const payload: OnboardSchoolPayload = {
      name: d.name,
      code: d.code,
      email: d.email || undefined,
      phone: d.phone || undefined,
      levelsOffered: d.levelsOffered,
      admin: {
        firstName: d.adminFirstName,
        lastName: d.adminLastName,
        email: d.adminEmail,
        phone: d.adminPhone || undefined,
        password: d.adminPassword,
      },
    };

    setSubmitting(true);
    try {
      const school = await schoolsApi.create(payload);
      onCreated(school);
      setValues(empty);
      setSubmitting(false);
      onOpenChange(false);
    } catch (err) {
      setServerError(getErrorMessage(err));
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle className="text-lg">Onboard a new school</DialogTitle>
          <DialogDescription>
            Creates the school and its first School Admin account together.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={onSubmit} className="space-y-5" noValidate>
          {serverError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>{serverError}</span>
            </div>
          )}

          <fieldset className="space-y-3">
            <legend className="text-xs font-semibold tracking-wide text-slate-500 uppercase">School details</legend>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="sm:col-span-2">
                <Field id="name" label="School name" error={errors.name}>
                  <Input id="name" value={values.name} onChange={(e) => set('name', e.target.value)} placeholder="Msingi Academy" />
                </Field>
              </div>
              <Field id="code" label="School code" error={errors.code}>
                <Input
                  id="code"
                  value={values.code}
                  onChange={(e) => set('code', e.target.value.toUpperCase())}
                  placeholder="MSA001"
                />
              </Field>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="email" label="School email (optional)" error={errors.email}>
                <Input id="email" type="email" value={values.email} onChange={(e) => set('email', e.target.value)} />
              </Field>
              <Field id="phone" label="School phone (optional)" error={errors.phone}>
                <Input id="phone" value={values.phone} onChange={(e) => set('phone', e.target.value)} placeholder="07XX XXX XXX" />
              </Field>
            </div>

            <div className="space-y-1.5">
              <Label>Levels offered</Label>
              <div className="grid gap-2 sm:grid-cols-3">
                {LEVELS.map((level) => {
                  const checked = values.levelsOffered.includes(level);
                  return (
                    <label
                      key={level}
                      className={`flex h-11 cursor-pointer items-center gap-2 rounded-lg border px-3 text-sm transition-colors ${
                        checked ? 'border-primary bg-emerald-50 text-emerald-900' : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="size-4 accent-emerald-500"
                        checked={checked}
                        onChange={() => toggleLevel(level)}
                      />
                      {LEVEL_LABELS[level]}
                    </label>
                  );
                })}
              </div>
              {errors.levelsOffered && <p className="text-xs text-red-600">{errors.levelsOffered}</p>}
            </div>
          </fieldset>

          <fieldset className="space-y-3">
            <legend className="text-xs font-semibold tracking-wide text-slate-500 uppercase">Initial School Admin</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id="adminFirstName" label="First name" error={errors.adminFirstName}>
                <Input id="adminFirstName" value={values.adminFirstName} onChange={(e) => set('adminFirstName', e.target.value)} />
              </Field>
              <Field id="adminLastName" label="Last name" error={errors.adminLastName}>
                <Input id="adminLastName" value={values.adminLastName} onChange={(e) => set('adminLastName', e.target.value)} />
              </Field>
              <Field id="adminEmail" label="Email" error={errors.adminEmail}>
                <Input id="adminEmail" type="email" autoComplete="off" value={values.adminEmail} onChange={(e) => set('adminEmail', e.target.value)} />
              </Field>
              <Field id="adminPhone" label="Phone (optional)" error={errors.adminPhone}>
                <Input id="adminPhone" value={values.adminPhone} onChange={(e) => set('adminPhone', e.target.value)} />
              </Field>
            </div>
            <Field id="adminPassword" label="Temporary password" error={errors.adminPassword}>
              <Input
                id="adminPassword"
                type="password"
                autoComplete="new-password"
                value={values.adminPassword}
                onChange={(e) => set('adminPassword', e.target.value)}
                placeholder="At least 8 characters"
              />
            </Field>
          </fieldset>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => handleOpenChange(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting && <Loader2 className="size-4 animate-spin" />}
              {submitting ? 'Creating…' : 'Onboard school'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
