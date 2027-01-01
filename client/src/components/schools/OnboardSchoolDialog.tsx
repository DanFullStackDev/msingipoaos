'use client';

import { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
} from 'lucide-react';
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

const HTTP_URL_REGEX = /^https?:\/\//i;

const formSchema = z.object({
  name: z.string().trim().min(2, 'School name is required').max(120),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{3,12}$/, 'Code must be 3–12 letters, numbers, - or _'),
  email: z.string().trim().email('Enter a valid school email').or(z.literal('')),
  phone: z.string().trim(),
  address: z.string().trim().max(240, 'Address must be 240 characters or less'),
  logoUrl: z
    .string()
    .trim()
    .refine((v) => !v || HTTP_URL_REGEX.test(v), 'Logo URL must start with http:// or https://'),
  levelsOffered: z.array(z.enum(['PRE_PRIMARY', 'PRIMARY', 'JUNIOR_SCHOOL'])).min(1, 'Select at least one level'),
  adminFirstName: z.string().trim().min(1, 'First name is required'),
  adminLastName: z.string().trim().min(1, 'Last name is required'),
  adminEmail: z.string().trim().email('Enter a valid admin email'),
  adminPhone: z.string().trim(),
  adminPassword: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

type FormValues = z.input<typeof formSchema>;
type Errors = Partial<Record<keyof FormValues, string>>;

interface CreatedReceipt {
  schoolName: string;
  schoolCode: string;
  adminName: string;
  adminEmail: string;
  temporaryPassword: string;
}

const empty: FormValues = {
  name: '',
  code: '',
  email: '',
  phone: '',
  address: '',
  logoUrl: '',
  levelsOffered: [],
  adminFirstName: '',
  adminLastName: '',
  adminEmail: '',
  adminPhone: '',
  adminPassword: '',
};

const PW_UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const PW_LOWER = 'abcdefghijkmnopqrstuvwxyz';
const PW_DIGITS = '23456789';
const PW_SYMBOLS = '!@#$%&*';
const PW_ALL = PW_UPPER + PW_LOWER + PW_DIGITS + PW_SYMBOLS;

function randomIndex(max: number): number {
  const arr = new Uint32Array(1);
  window.crypto.getRandomValues(arr);
  return arr[0] % max;
}

export function generateStrongPassword(length = 12): string {
  const chars = [
    PW_UPPER[randomIndex(PW_UPPER.length)],
    PW_LOWER[randomIndex(PW_LOWER.length)],
    PW_DIGITS[randomIndex(PW_DIGITS.length)],
    PW_SYMBOLS[randomIndex(PW_SYMBOLS.length)],
  ];
  while (chars.length < length) {
    chars.push(PW_ALL[randomIndex(PW_ALL.length)]);
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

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
  const [showPassword, setShowPassword] = useState(false);
  const [receipt, setReceipt] = useState<CreatedReceipt | null>(null);
  const [copied, setCopied] = useState(false);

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

  function resetAll() {
    setValues(empty);
    setErrors({});
    setServerError(null);
    setShowPassword(false);
    setReceipt(null);
    setCopied(false);
  }

  function handleOpenChange(next: boolean) {
    if (submitting) return;
    if (!next) resetAll();
    onOpenChange(next);
  }

  function handleGenerate() {
    const pw = generateStrongPassword(12);
    set('adminPassword', pw);
    setShowPassword(true);
    setErrors((prev) => ({ ...prev, adminPassword: undefined }));
  }

  async function copyCredentials() {
    if (!receipt) return;
    const text = [
      `MsingiPoaOS School Admin Login`,
      `School: ${receipt.schoolName} (${receipt.schoolCode})`,
      `Admin: ${receipt.adminName}`,
      `Email: ${receipt.adminEmail}`,
      `Temporary Password: ${receipt.temporaryPassword}`,
      `Note: You will be prompted to change this password on first sign-in.`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setServerError('Could not copy automatically. Please copy the credentials manually.');
    }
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
      address: d.address || undefined,
      logoUrl: d.logoUrl || undefined,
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
      setReceipt({
        schoolName: school.name,
        schoolCode: school.code,
        adminName: `${d.adminFirstName} ${d.adminLastName}`,
        adminEmail: d.adminEmail,
        temporaryPassword: d.adminPassword,
      });
      setValues(empty);
      setShowPassword(false);
    } catch (err) {
      setServerError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-xl">
        {receipt ? (
          <div className="space-y-5">
            <DialogHeader>
              <div className="flex items-center gap-2 text-emerald-700">
                <CheckCircle2 className="size-5 shrink-0" />
                <DialogTitle className="text-lg">School onboarded successfully</DialogTitle>
              </div>
              <DialogDescription>
                Share these one-time login credentials securely with the School Admin. They will be prompted to set a
                new password on first sign-in.
              </DialogDescription>
            </DialogHeader>

            {serverError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
              >
                <AlertCircle className="mt-0.5 size-4 shrink-0" />
                <span>{serverError}</span>
              </div>
            )}

            <div className="space-y-2.5 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4 text-sm">
              <div className="flex justify-between gap-4">
                <span className="text-slate-600">School</span>
                <span className="text-right font-semibold text-slate-900">
                  {receipt.schoolName} ({receipt.schoolCode})
                </span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-slate-600">Admin Name</span>
                <span className="text-right font-medium text-slate-900">{receipt.adminName}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-slate-600">Email</span>
                <span className="text-right font-mono text-xs text-slate-900">{receipt.adminEmail}</span>
              </div>
              <div className="flex items-center justify-between gap-4 border-t border-emerald-200/80 pt-2.5">
                <span className="text-slate-600">Temporary Password</span>
                <code className="rounded bg-white px-2 py-1 font-mono text-sm font-semibold text-emerald-800 ring-1 ring-emerald-200">
                  {receipt.temporaryPassword}
                </code>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => void copyCredentials()}>
                {copied ? <Check className="size-4 text-emerald-600" /> : <Copy className="size-4" />}
                {copied ? 'Copied' : 'Copy Credentials'}
              </Button>
              <Button type="button" onClick={() => handleOpenChange(false)}>
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <>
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
                <legend className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  School details
                </legend>
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-2">
                    <Field id="name" label="School name" error={errors.name}>
                      <Input
                        id="name"
                        value={values.name}
                        onChange={(e) => set('name', e.target.value)}
                        placeholder="Msingi Academy"
                      />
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
                    <Input
                      id="email"
                      type="email"
                      value={values.email}
                      onChange={(e) => set('email', e.target.value)}
                    />
                  </Field>
                  <Field id="phone" label="School phone (optional)" error={errors.phone}>
                    <Input
                      id="phone"
                      value={values.phone}
                      onChange={(e) => set('phone', e.target.value)}
                      placeholder="07XX XXX XXX"
                    />
                  </Field>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field id="address" label="Physical / postal address (optional)" error={errors.address}>
                    <Input
                      id="address"
                      value={values.address}
                      onChange={(e) => set('address', e.target.value)}
                      placeholder="P.O. Box 123, Nairobi"
                    />
                  </Field>
                  <Field id="logoUrl" label="Logo URL (optional)" error={errors.logoUrl}>
                    <Input
                      id="logoUrl"
                      type="url"
                      value={values.logoUrl}
                      onChange={(e) => set('logoUrl', e.target.value)}
                      placeholder="https://..."
                    />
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
                            checked
                              ? 'border-primary bg-emerald-50 text-emerald-900'
                              : 'border-slate-200 hover:bg-slate-50'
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
                <legend className="text-xs font-semibold tracking-wide text-slate-500 uppercase">
                  Initial School Admin
                </legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field id="adminFirstName" label="First name" error={errors.adminFirstName}>
                    <Input
                      id="adminFirstName"
                      value={values.adminFirstName}
                      onChange={(e) => set('adminFirstName', e.target.value)}
                    />
                  </Field>
                  <Field id="adminLastName" label="Last name" error={errors.adminLastName}>
                    <Input
                      id="adminLastName"
                      value={values.adminLastName}
                      onChange={(e) => set('adminLastName', e.target.value)}
                    />
                  </Field>
                  <Field id="adminEmail" label="Email" error={errors.adminEmail}>
                    <Input
                      id="adminEmail"
                      type="email"
                      autoComplete="off"
                      value={values.adminEmail}
                      onChange={(e) => set('adminEmail', e.target.value)}
                    />
                  </Field>
                  <Field id="adminPhone" label="Phone (optional)" error={errors.adminPhone}>
                    <Input
                      id="adminPhone"
                      value={values.adminPhone}
                      onChange={(e) => set('adminPhone', e.target.value)}
                      placeholder="07XX XXX XXX"
                    />
                  </Field>
                </div>
                <Field id="adminPassword" label="Temporary password" error={errors.adminPassword}>
                  <div className="flex gap-2">
                    <div className="relative flex-1">
                      <Input
                        id="adminPassword"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={values.adminPassword}
                        onChange={(e) => set('adminPassword', e.target.value)}
                        placeholder="At least 8 characters"
                        className="pr-10"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute inset-y-0 right-0 flex items-center px-3 text-slate-400 hover:text-slate-700"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                      >
                        {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </button>
                    </div>
                    <Button type="button" variant="outline" onClick={handleGenerate}>
                      <RefreshCw className="size-4" /> Generate
                    </Button>
                  </div>
                </Field>
              </fieldset>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => handleOpenChange(false)}
                  disabled={submitting}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={submitting}>
                  {submitting && <Loader2 className="size-4 animate-spin" />}
                  {submitting ? 'Creating…' : 'Onboard school'}
                </Button>
              </DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
