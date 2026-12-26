'use client';

import { useCallback, useEffect, useState } from 'react';
import { getErrorMessage } from '@/lib/api';

/**
 * Tiny data-loading hook. `fetcher` MUST be referentially stable (wrap in useCallback).
 * `reload()` re-runs it, keeping the previous data on screen while loading.
 */
export function useAsync<T>(fetcher: () => Promise<T>, enabled = true) {
  const [state, setState] = useState<{ data: T | null; error: string | null; loading: boolean }>({
    data: null,
    error: null,
    loading: true,
  });
  const [key, setKey] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    fetcher()
      .then((data) => {
        if (!cancelled) setState({ data, error: null, loading: false });
      })
      .catch((err) => {
        if (!cancelled) setState((s) => ({ ...s, error: getErrorMessage(err), loading: false }));
      });
    return () => {
      cancelled = true;
    };
  }, [fetcher, key, enabled]);

  const reload = useCallback(() => {
    setState((s) => ({ ...s, loading: true }));
    setKey((k) => k + 1);
  }, []);

  const setData = useCallback((updater: (prev: T | null) => T | null) => {
    setState((s) => ({ ...s, data: updater(s.data) }));
  }, []);

  return { ...state, reload, setData };
}
