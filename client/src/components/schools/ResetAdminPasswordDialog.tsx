'use client';

import { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  RefreshCw,
} from 'lucide-react';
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
import { SimpleSelect } from '@/components/academics/shared';
import { generateStrongPassword } from '@/components/schools/OnboardSchoolDialog';
import { getErrorMessage, schoolsApi } from '@/lib/api';
import type { ResetSchoolAdminPasswordResult, School } from '@/types';

function ResetAdminBody({
  school,
  onOpenChange,
}: {
  school: School;
  onOpenChange: (open: boolean) => void;
}) {
  const admins = school.admins ?? [];
  const [selectedAdminId, setSelectedAdminId] = useState(admins[0]?._id ?? '');
  const [customPassword, setCustomPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ResetSchoolAdminPasswordResult | null>(null);
  const [copied, setCopied] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!selectedAdminId) {
      setError('Select a School Admin account.');
      return;
    }
    const trimmedPassword = customPassword.trim();
    if (trimmedPassword && trimmedPassword.length < 8) {
      setError('Custom temporary password must be at least 8 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const data = await schoolsApi.resetAdminPassword(
        school._id,
        selectedAdminId,
        trimmedPassword ? { password: trimmedPassword } : undefined,
      );
      setResult(data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  async function copyCredentials() {
    if (!result) return;
    const text = [
      `MsingiPoaOS Password Reset`,
      `School: ${school.name} (${school.code})`,
      `Admin: ${result.admin.firstName} ${result.admin.lastName}`,
      `Email: ${result.admin.email}`,
      `Temporary Password: ${result.temporaryPassword}`,
      `Note: All previous sessions have been signed out. You will be asked to change this password on sign-in.`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setError('Could not copy automatically. Please copy the temporary password manually.');
    }
  }

  if (result) {
    return (
      <div className="space-y-4">
        <DialogHeader>
          <div className="flex items-center gap-2 text-emerald-700">
            <CheckCircle2 className="size-5 shrink-0" />
            <DialogTitle className="text-lg">Password reset complete</DialogTitle>
          </div>
          <DialogDescription>
            This temporary password is shown only once. All active sessions for this admin have been revoked.
          </DialogDescription>
        </DialogHeader>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-4 text-sm">
          <div className="flex justify-between gap-4">
            <span className="text-slate-600">School</span>
            <span className="font-semibold text-slate-900">
              {school.name} ({school.code})
            </span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-slate-600">Admin</span>
            <span className="font-medium text-slate-900">
              {result.admin.firstName} {result.admin.lastName}
            </span>
          </div>
          <div className="flex justify-between gap-4">
            <span className="text-slate-600">Email</span>
            <span className="font-mono text-xs text-slate-900">{result.admin.email}</span>
          </div>
          <div className="flex items-center justify-between gap-4 border-t border-amber-200/80 pt-2.5">
            <span className="text-slate-600">Temporary Password</span>
            <code className="rounded bg-white px-2.5 py-1 font-mono text-sm font-semibold text-slate-900 ring-1 ring-amber-300">
              {result.temporaryPassword}
            </code>
          </div>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => void copyCredentials()}>
            {copied ? <Check className="size-4 text-emerald-600" /> : <Copy className="size-4" />}
            {copied ? 'Copied' : 'Copy Credentials'}
          </Button>
          <Button type="button" onClick={() => onOpenChange(false)}>
            Done
          </Button>
        </DialogFooter>
      </div>
    );
  }

  return (
    <>
      <DialogHeader>
        <div className="flex items-center gap-2">
          <KeyRound className="size-5 text-primary" />
          <DialogTitle className="text-lg">Reset School Admin password</DialogTitle>
        </div>
        <DialogDescription>
          Issue a one-time temporary password for <span className="font-medium text-slate-900">{school.name}</span>.
          Active sessions will be signed out immediately.
        </DialogDescription>
      </DialogHeader>

      {admins.length === 0 ? (
        <div className="space-y-4">
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            No School Admin account was found for this school.
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Close
            </Button>
          </DialogFooter>
        </div>
      ) : (
        <form onSubmit={onSubmit} className="space-y-4" noValidate>
          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {admins.length === 1 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm">
              <p className="font-medium text-slate-900">
                {admins[0].firstName} {admins[0].lastName}
              </p>
              <p className="font-mono text-xs text-slate-500">{admins[0].email}</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              <Label htmlFor="reset-admin-select">School Admin account</Label>
              <SimpleSelect
                id="reset-admin-select"
                value={selectedAdminId}
                onValueChange={setSelectedAdminId}
                options={admins.map((a) => ({
                  value: a._id,
                  label: `${a.firstName} ${a.lastName} (${a.email})`,
                }))}
                placeholder="Select a School Admin"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="reset-custom-password">Temporary password (optional)</Label>
            <div className="flex gap-2">
              <Input
                id="reset-custom-password"
                type="text"
                autoComplete="new-password"
                value={customPassword}
                onChange={(e) => setCustomPassword(e.target.value)}
                placeholder="Leave blank to auto-generate securely"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => setCustomPassword(generateStrongPassword(12))}
              >
                <RefreshCw className="size-4" /> Generate
              </Button>
            </div>
            <p className="text-xs text-slate-500">
              The admin will be required to change this password immediately upon their next login.
            </p>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting && <Loader2 className="size-4 animate-spin" />}
              {submitting ? 'Resetting…' : 'Reset password'}
            </Button>
          </DialogFooter>
        </form>
      )}
    </>
  );
}

export function ResetAdminPasswordDialog({
  school,
  open,
  onOpenChange,
}: {
  school: School | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open && school && (
          <ResetAdminBody key={school._id} school={school} onOpenChange={onOpenChange} />
        )}
      </DialogContent>
    </Dialog>
  );
}
