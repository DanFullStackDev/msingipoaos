'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { getErrorMessage } from '@/lib/api';

/**
 * Tiny data-loading hook. `fetcher` MUST be referentially stable (wrap in useCallback).
 * `reload()` re-runs it, keeping the previous data on screen while loading.
 *
 * `loading` is derived from `enabled` and the latest settled run token so it starts
 * `false` when disabled and clears immediately if `enabled` flips to `false`.
 */
export function useAsync<T>(fetcher: () => Promise<T>, enabled = true) {
  const [key, setKey] = useState(0);
  const runToken = useMemo(() => ({ fetcher, key, enabled }), [fetcher, key, enabled]);
  const [state, setState] = useState<{
    data: T | null;
    error: string | null;
    settledToken: object | null;
  }>({
    data: null,
    error: null,
    settledToken: null,
  });

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    fetcher()
      .then((data) => {
        if (!cancelled) setState({ data, error: null, settledToken: runToken });
      })
      .catch((err) => {
        if (!cancelled) {
          setState((s) => ({ ...s, error: getErrorMessage(err), settledToken: runToken }));
        }
      });
    return () => {
      cancelled = true;
    };
  }, [fetcher, enabled, runToken]);

  const reload = useCallback(() => {
    setKey((k) => k + 1);
  }, []);

  const setData = useCallback((updater: (prev: T | null) => T | null) => {
    setState((s) => ({ ...s, data: updater(s.data) }));
  }, []);

  const loading = Boolean(enabled) && state.settledToken !== runToken;

  return { data: state.data, error: state.error, loading, reload, setData };
}
