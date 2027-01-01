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
import { LEVEL_LABELS, type School, type SchoolLevel, type UpdateSchoolPayload } from '@/types';

const LEVELS = Object.keys(LEVEL_LABELS) as SchoolLevel[];
const HTTP_URL_REGEX = /^https?:\/\//i;

const editSchema = z.object({
  name: z.string().trim().min(2, 'School name must be at least 2 characters').max(120),
  email: z.string().trim().email('Enter a valid school email').or(z.literal('')),
  phone: z.string().trim(),
  address: z.string().trim().max(240, 'Address must be 240 characters or less'),
  logoUrl: z
    .string()
    .trim()
    .refine((v) => !v || HTTP_URL_REGEX.test(v), 'Logo URL must start with http:// or https://'),
  levelsOffered: z
    .array(z.enum(['PRE_PRIMARY', 'PRIMARY', 'JUNIOR_SCHOOL']))
    .min(1, 'Select at least one level'),
});

type FormValues = z.input<typeof editSchema>;
type Errors = Partial<Record<keyof FormValues, string>>;

function EditSchoolBody({
  school,
  onOpenChange,
  onUpdated,
}: {
  school: School;
  onOpenChange: (open: boolean) => void;
  onUpdated: (school: School) => void;
}) {
  const [values, setValues] = useState<FormValues>({
    name: school.name,
    email: school.email ?? '',
    phone: school.phone ?? '',
    address: school.address ?? '',
    logoUrl: school.logoUrl ?? '',
    levelsOffered: [...school.levelsOffered],
  });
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

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);

    const parsed = editSchema.safeParse(values);
    if (!parsed.success) {
      const flat = parsed.error.flatten().fieldErrors as Record<string, string[] | undefined>;
      const next: Errors = {};
      for (const [k, v] of Object.entries(flat)) next[k as keyof FormValues] = v?.[0];
      setErrors(next);
      return;
    }
    setErrors({});

    const d = parsed.data;
    const payload: UpdateSchoolPayload = {
      name: d.name,
      email: d.email || null,
      phone: d.phone || null,
      address: d.address || null,
      logoUrl: d.logoUrl || null,
      levelsOffered: d.levelsOffered,
    };

    setSubmitting(true);
    try {
      const updated = await schoolsApi.update(school._id, payload);
      onUpdated(updated);
      onOpenChange(false);
    } catch (err) {
      setServerError(getErrorMessage(err));
      setSubmitting(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="text-lg">Edit school profile</DialogTitle>
        <DialogDescription>
          Update details or expand levels offered for <span className="font-medium text-slate-900">{school.name}</span>{' '}
          (<span className="font-mono text-xs">{school.code}</span>).
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        {serverError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{serverError}</span>
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="edit-school-name">School name</Label>
          <Input
            id="edit-school-name"
            value={values.name}
            onChange={(e) => set('name', e.target.value)}
          />
          {errors.name && <p className="text-xs text-red-600">{errors.name}</p>}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="edit-school-email">School email</Label>
            <Input
              id="edit-school-email"
              type="email"
              value={values.email}
              onChange={(e) => set('email', e.target.value)}
              placeholder="info@school.ac.ke"
            />
            {errors.email && <p className="text-xs text-red-600">{errors.email}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edit-school-phone">School phone</Label>
            <Input
              id="edit-school-phone"
              value={values.phone}
              onChange={(e) => set('phone', e.target.value)}
              placeholder="07XX XXX XXX"
            />
            {errors.phone && <p className="text-xs text-red-600">{errors.phone}</p>}
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-school-address">Physical / postal address</Label>
          <Input
            id="edit-school-address"
            value={values.address}
            onChange={(e) => set('address', e.target.value)}
            placeholder="P.O. Box 123, Nairobi"
          />
          {errors.address && <p className="text-xs text-red-600">{errors.address}</p>}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="edit-school-logo">Logo URL</Label>
          <Input
            id="edit-school-logo"
            type="url"
            value={values.logoUrl}
            onChange={(e) => set('logoUrl', e.target.value)}
            placeholder="https://..."
          />
          {errors.logoUrl && <p className="text-xs text-red-600">{errors.logoUrl}</p>}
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
          <p className="text-xs text-slate-500">
            New levels can be added anytime. Existing levels cannot be removed while grades or learning areas exist.
          </p>
          {errors.levelsOffered && <p className="text-xs text-red-600">{errors.levelsOffered}</p>}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting}>
            {submitting && <Loader2 className="size-4 animate-spin" />}
            {submitting ? 'Saving…' : 'Save changes'}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}

export function EditSchoolDialog({
  school,
  open,
  onOpenChange,
  onUpdated,
}: {
  school: School | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdated: (school: School) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        {open && school && (
          <EditSchoolBody
            key={school._id}
            school={school}
            onOpenChange={onOpenChange}
            onUpdated={onUpdated}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
