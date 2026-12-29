'use client';

import { useState } from 'react';
import { CalendarClock, Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { academicsApi, getErrorMessage } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { useAcademicStore } from '@/store/academicStore';
import { useAuthStore } from '@/store/authStore';

export function TermTransitionBanner({ onSwitched }: { onSwitched?: () => void }) {
  const role = useAuthStore((s) => s.user?.role);
  const current = useAcademicStore((s) => s.current);
  const setCurrent = useAcademicStore((s) => s.setCurrent);

  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const canSwitch = role === 'SCHOOL_ADMIN' || role === 'DEPUTY_HEAD';
  const year = current?.year;
  const suggested = current?.suggestedTerm;
  const bannerKey = year && suggested ? `${year._id}:${suggested.name}` : null;

  if (!canSwitch || !year || !suggested || !bannerKey || dismissedKey === bannerKey) {
    return null;
  }

  async function handleSwitch() {
    if (!year || !suggested) return;
    setSwitching(true);
    setError(null);
    try {
      const updated = await academicsApi.activateYear(year._id, suggested.name);
      setCurrent({
        year: { _id: updated._id, name: updated.name },
        term: updated.terms.find((t) => t.isCurrent) ?? null,
        suggestedTerm: null,
      });
      onSwitched?.();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSwitching(false);
    }
  }

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-950 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-2.5">
        <CalendarClock className="mt-0.5 size-5 shrink-0 text-emerald-600" />
        <div className="space-y-0.5">
          <p className="font-semibold">
            {suggested.name} has started ({formatDate(suggested.startDate)} – {formatDate(suggested.endDate)})
          </p>
          <p className="text-xs text-emerald-800">
            Your active term is currently set to <strong>{current?.term?.name ?? 'none'}</strong>. Switch to{' '}
            <strong>{suggested.name}</strong> so attendance, fees, and reports reflect the current term.
          </p>
          {error && <p className="pt-1 text-xs font-medium text-red-700">{error}</p>}
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 pl-7 sm:pl-0">
        <Button
          size="sm"
          className="h-9 bg-emerald-600 font-semibold text-white hover:bg-emerald-700"
          disabled={switching}
          onClick={() => void handleSwitch()}
        >
          {switching && <Loader2 className="size-3.5 animate-spin" />}
          Switch to {suggested.name}
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Dismiss reminder"
          className="text-emerald-800 hover:bg-emerald-100"
          onClick={() => setDismissedKey(bannerKey)}
        >
          <X className="size-4" />
        </Button>
      </div>
    </div>
  );
}
