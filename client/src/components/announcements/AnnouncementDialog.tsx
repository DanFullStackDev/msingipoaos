'use client';

import { useState } from 'react';
import { Loader2, Megaphone } from 'lucide-react';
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
import { announcementsApi, getErrorMessage } from '@/lib/api';
import {
  ANNOUNCEMENT_AUDIENCES,
  ANNOUNCEMENT_AUDIENCE_LABELS,
  ANNOUNCEMENT_LEVEL_LABELS,
  ANNOUNCEMENT_TARGET_LEVELS,
  type AnnouncementAudience,
  type AnnouncementTargetLevel,
} from '@/types';

export function AnnouncementDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        {open && <AnnouncementForm onClose={() => onOpenChange(false)} onCreated={onCreated} />}
      </DialogContent>
    </Dialog>
  );
}

function AnnouncementForm({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [audience, setAudience] = useState<string>('ALL');
  const [targetLevel, setTargetLevel] = useState<string>('ALL');
  const [isPinned, setIsPinned] = useState(false);
  const [errors, setErrors] = useState<{ title?: string; body?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setServerError(null);

    const next: typeof errors = {};
    if (!title.trim() || title.trim().length < 2) next.title = 'Enter a title';
    if (!body.trim() || body.trim().length < 2) next.body = 'Enter the announcement message';
    setErrors(next);
    if (Object.keys(next).length) return;

    setSaving(true);
    try {
      await announcementsApi.create({
        title: title.trim(),
        body: body.trim(),
        audience: audience as AnnouncementAudience,
        targetLevel: targetLevel as AnnouncementTargetLevel,
        isPinned,
      });
      onCreated();
      onClose();
    } catch (err) {
      setServerError(getErrorMessage(err));
      setSaving(false);
    }
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2 text-lg">
          <Megaphone className="size-5 text-primary" /> New Announcement
        </DialogTitle>
        <DialogDescription>
          Post a notice to all users, staff only, or parents (optionally filtered by CBE level).
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <ErrorAlert message={serverError} />

        <div className="space-y-1.5">
          <Label htmlFor="ann-title">Title</Label>
          <Input
            id="ann-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Mid-Term Closing Date & Academic Clinics"
            className="h-10"
          />
          <FieldError message={errors.title} />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="ann-body">Message</Label>
          <Textarea
            id="ann-body"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Write the full announcement details…"
            className="min-h-28 text-sm"
          />
          <FieldError message={errors.body} />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Audience</Label>
            <SimpleSelect
              value={audience}
              onValueChange={setAudience}
              options={ANNOUNCEMENT_AUDIENCES.map((a) => ({
                value: a,
                label: ANNOUNCEMENT_AUDIENCE_LABELS[a],
              }))}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Target CBE Level</Label>
            <SimpleSelect
              value={targetLevel}
              onValueChange={setTargetLevel}
              options={ANNOUNCEMENT_TARGET_LEVELS.map((l) => ({
                value: l,
                label: ANNOUNCEMENT_LEVEL_LABELS[l],
              }))}
            />
          </div>
        </div>

        <label
          className={`flex h-10 cursor-pointer items-center gap-2.5 rounded-lg border px-3 text-sm transition-colors ${
            isPinned ? 'border-emerald-500 bg-emerald-50 text-emerald-900' : 'border-slate-200 hover:bg-slate-50'
          }`}
        >
          <input
            type="checkbox"
            className="size-4 accent-emerald-500"
            checked={isPinned}
            onChange={(e) => setIsPinned(e.target.checked)}
          />
          <span className="font-medium">Pin to the top of the feed</span>
        </label>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" disabled={saving} className="font-semibold">
            {saving && <Loader2 className="size-4 animate-spin" />}
            {saving ? 'Posting…' : 'Post Announcement'}
          </Button>
        </DialogFooter>
      </form>
    </>
  );
}
