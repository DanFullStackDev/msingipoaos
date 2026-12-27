'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2, Megaphone, Pin, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog, ErrorAlert } from '@/components/academics/shared';
import { AnnouncementDialog } from '@/components/announcements/AnnouncementDialog';
import { useAsync } from '@/hooks/useAsync';
import { announcementsApi } from '@/lib/api';
import { formatDateTime } from '@/lib/format';
import { useAuthStore } from '@/store/authStore';
import {
  ANNOUNCEMENT_AUDIENCE_LABELS,
  ANNOUNCEMENT_LEVEL_LABELS,
  SCHOOL_ALL_ROLES,
  type Announcement,
} from '@/types';

export default function AnnouncementsPage() {
  const router = useRouter();
  const token = useAuthStore((s) => s.token);
  const role = useAuthStore((s) => s.user?.role);

  const [dialogOpen, setDialogOpen] = useState(false);
  const [toDelete, setToDelete] = useState<Announcement | null>(null);

  useEffect(() => {
    if (role && !SCHOOL_ALL_ROLES.includes(role)) {
      router.replace('/dashboard');
    }
  }, [role, router]);

  const canAccess = Boolean(token && role && SCHOOL_ALL_ROLES.includes(role));
  const fetcher = useCallback(() => announcementsApi.list(), []);
  const { data: announcements, loading, error, reload } = useAsync(fetcher, canAccess);

  if (!role || !SCHOOL_ALL_ROLES.includes(role)) return null;

  const canWrite = role === 'SCHOOL_ADMIN' || role === 'DEPUTY_HEAD';
  const list = announcements ?? [];

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Announcements</h2>
          <p className="mt-1 text-sm text-slate-500">
            School notices, term calendar updates, and level-specific circulars.
          </p>
        </div>

        {canWrite && (
          <Button className="h-10 self-start font-semibold sm:self-auto" onClick={() => setDialogOpen(true)}>
            <Plus className="size-4" /> New Announcement
          </Button>
        )}
      </div>

      <ErrorAlert message={error} />

      {loading && !announcements ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
          <Loader2 className="size-4 animate-spin" /> Loading announcements…
        </div>
      ) : list.length === 0 ? (
        <Card className="items-center gap-2 bg-white py-16 text-center">
          <Megaphone className="size-8 text-slate-300" />
          <p className="font-medium text-slate-900">No announcements yet</p>
          <p className="text-sm text-slate-500">
            {canWrite
              ? 'Post your first notice for staff or parents.'
              : 'School notices will appear here as soon as they are posted.'}
          </p>
        </Card>
      ) : (
        <div className="space-y-4">
          {list.map((item) => (
            <Card
              key={item._id}
              className={`bg-white p-5 ${item.isPinned ? 'border-emerald-300 ring-1 ring-emerald-200/70' : ''}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {item.isPinned && (
                      <Badge className="bg-emerald-500 text-white">
                        <Pin className="size-3" /> Pinned
                      </Badge>
                    )}
                    <Badge variant="secondary">{ANNOUNCEMENT_AUDIENCE_LABELS[item.audience]}</Badge>
                    {item.targetLevel !== 'ALL' && (
                      <Badge variant="outline">{ANNOUNCEMENT_LEVEL_LABELS[item.targetLevel]}</Badge>
                    )}
                  </div>
                  <h3 className="text-lg font-semibold text-slate-900">{item.title}</h3>
                </div>

                {canWrite && (
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label="Delete announcement"
                    className="shrink-0 text-slate-500 hover:text-red-600"
                    onClick={() => setToDelete(item)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                )}
              </div>

              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-700">
                {item.body}
              </p>

              <p className="mt-3 border-t border-slate-100 pt-2.5 text-xs text-slate-400">
                Posted by{' '}
                {item.createdBy
                  ? `${item.createdBy.firstName} ${item.createdBy.lastName}`
                  : 'Administration'}{' '}
                · {formatDateTime(item.createdAt)}
              </p>
            </Card>
          ))}
        </div>
      )}

      {canWrite && (
        <AnnouncementDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          onCreated={reload}
        />
      )}

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(open) => !open && setToDelete(null)}
        title={`Delete “${toDelete?.title ?? ''}”?`}
        description="This removes the announcement for all staff and parents."
        onConfirm={async () => {
          await announcementsApi.delete(toDelete!._id);
          reload();
        }}
      />
    </div>
  );
}
