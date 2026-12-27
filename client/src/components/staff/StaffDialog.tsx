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
import { ErrorAlert, FieldError, SimpleSelect } from '@/components/academics/shared';
import { getErrorMessage, staffApi } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import {
  CREATABLE_STAFF_ROLES,
  ROLE_LABELS,
  type CreatableStaffRole,
  type StaffMember,
} from '@/types';

const DEPUTY_ALLOWED_ROLES: CreatableStaffRole[] = ['CLASS_TEACHER', 'SUBJECT_TEACHER'];

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function StaffDialog({
  open,
  onOpenChange,
  staff,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  staff: StaffMember | null;
  onSaved: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        {open && <StaffForm staff={staff} onClose={() => onOpenChange(false)} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  );
}

function StaffForm({
  staff,
  onClose,
  onSaved,
}: {
  staff: StaffMember | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const currentUserRole = useAuthStore((s) => s.user?.role);
  const availableRoles =
    currentUserRole === 'DEPUTY_HEAD' ? DEPUTY_ALLOWED_ROLES : CREATABLE_STAFF_ROLES;
  const isEditingAdmin = staff?.role === 'SCHOOL_ADMIN';

  const [firstName, setFirstName] = useState(staff?.firstName ?? '');
  const [lastName, setLastName] = useState(staff?.lastName ?? '');
  const [email, setEmail] = useState(staff?.email ?? '');
  const [phone, setPhone] = useState(staff?.phone ?? '');
  const [role, setRole] = useState<string>(
    staff && !isEditingAdmin ? staff.role : 'CLASS_TEACHER',
  );
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{
    firstName?: string;
    lastName?: string;
    email?: string;
    role?: string;
    password?: string;
  }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);

    const next: typeof errors = {};
    if (!firstName.trim()) next.firstName = 'First name is required';
    if (!lastName.trim()) next.lastName = 'Last name is required';
    if (!staff) {
      if (!email.trim()) next.email = 'Email is required';
      else if (!EMAIL_RE.test(email.trim())) next.email = 'Enter a valid email address';
      if (password.length < 8) next.password = 'Password must be at least 8 characters';
    } else if (password && password.length < 8) {
      next.password = 'Password must be at least 8 characters';
    }
    if (!isEditingAdmin && !role) next.role = 'Select a role';

    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    try {
      if (staff) {
        await staffApi.update(staff._id, {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          phone: phone.trim() ? phone.trim() : null,
          ...(isEditingAdmin ? {} : { role: role as CreatableStaffRole }),
          ...(password ? { password } : {}),
        });
      } else {
        await staffApi.create({
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          email: email.trim().toLowerCase(),
          phone: phone.trim() || undefined,
          role: role as CreatableStaffRole,
          password,
        });
      }
      onSaved();
      onClose();
    } catch (err) {
      setServerError(getErrorMessage(err));
      setSaving(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="text-lg">
          {staff ? `Edit ${staff.firstName} ${staff.lastName}` : 'Add staff member'}
        </DialogTitle>
        <DialogDescription>
          {staff
            ? 'Update profile details, role, or reset their password.'
            : currentUserRole === 'DEPUTY_HEAD'
              ? 'Create an account for a Class Teacher or Subject Teacher.'
              : 'Create an account for a Deputy Head, Bursar, Class Teacher, or Subject Teacher.'}
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <ErrorAlert message={serverError} />

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="staff-first">First name</Label>
            <Input
              id="staff-first"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              placeholder="e.g. Jane"
              className="h-10"
            />
            <FieldError message={errors.firstName} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="staff-last">Last name</Label>
            <Input
              id="staff-last"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
              placeholder="e.g. Wanjiku"
              className="h-10"
            />
            <FieldError message={errors.lastName} />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="staff-email">Email</Label>
            <Input
              id="staff-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={!!staff}
              placeholder="jane@school.ac.ke"
              className="h-10"
            />
            <FieldError message={errors.email} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="staff-phone">Phone (optional)</Label>
            <Input
              id="staff-phone"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="07XX XXX XXX"
              className="h-10"
            />
          </div>
        </div>

        {!isEditingAdmin && (
          <div className="space-y-1.5">
            <Label htmlFor="staff-role">Role</Label>
            <SimpleSelect
              id="staff-role"
              value={role}
              onValueChange={setRole}
              options={availableRoles.map((r) => ({ value: r, label: ROLE_LABELS[r] }))}
            />
            <FieldError message={errors.role} />
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="staff-password">
            {staff ? 'Reset password (optional)' : 'Temporary password'}
          </Label>
          <Input
            id="staff-password"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder={staff ? 'Leave blank to keep current password' : 'At least 8 characters'}
            className="h-10"
          />
          <FieldError message={errors.password} />
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            {saving ? 'Saving…' : staff ? 'Save changes' : 'Create staff'}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
