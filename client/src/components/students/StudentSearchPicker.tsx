'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { studentsApi } from '@/lib/api';
import type { Student } from '@/types';

function formatStudentLabel(s: Student): string {
  const name = [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ');
  const placement = [s.currentGradeId?.name, s.currentStreamId?.name].filter(Boolean).join(' ');
  return placement ? `${name} (${s.admissionNumber} · ${placement})` : `${name} (${s.admissionNumber})`;
}

export function StudentSearchPicker({
  value,
  onSelect,
  allowAll = false,
  placeholder = 'Search learner by name, adm no, or UPI…',
  id,
}: {
  value: Student | null;
  onSelect: (student: Student | null) => void;
  allowAll?: boolean;
  placeholder?: string;
  id?: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [results, setResults] = useState<Student[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Debounce search input by 300ms (async callback keeps React Compiler lint clean).
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  // Fetch up to 20 active learners matching the debounced query while dropdown is open.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setSearchError(null);
      studentsApi
        .list({ status: 'ACTIVE', search: debouncedQuery || undefined, limit: 20 })
        .then((res) => {
          if (!cancelled) setResults(res.students);
        })
        .catch(() => {
          if (!cancelled) setSearchError('Unable to load learners right now.');
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, debouncedQuery]);

  // Close on outside click.
  useEffect(() => {
    if (!open) return;
    function onPointerDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  function handleChoose(student: Student | null) {
    onSelect(student);
    setQuery('');
    setDebouncedQuery('');
    setOpen(false);
  }

  return (
    <div ref={containerRef} className="relative w-full">
      {value && !open ? (
        <div className="flex h-10 items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm">
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="min-w-0 flex-1 truncate text-left font-medium text-slate-900"
            title={formatStudentLabel(value)}
          >
            {formatStudentLabel(value)}
          </button>
          <button
            type="button"
            aria-label="Clear selected learner"
            onClick={() => handleChoose(null)}
            className="shrink-0 text-slate-400 hover:text-slate-700"
          >
            <X className="size-4" />
          </button>
        </div>
      ) : (
        <div className="relative">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-slate-400" />
          <Input
            id={id}
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!open) setOpen(true);
            }}
            placeholder={placeholder}
            className="h-10 bg-white pl-9 pr-8"
          />
          {loading && (
            <Loader2 className="absolute top-1/2 right-2.5 size-4 -translate-y-1/2 animate-spin text-slate-400" />
          )}
        </div>
      )}

      {open && (
        <div className="absolute z-40 mt-1 max-h-64 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white p-1 shadow-lg">
          {allowAll && (
            <button
              type="button"
              onClick={() => handleChoose(null)}
              className={`flex w-full items-center rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-slate-50 ${
                value === null ? 'bg-emerald-50 font-medium text-emerald-800' : 'text-slate-700'
              }`}
            >
              All learners
            </button>
          )}

          {searchError ? (
            <p className="px-3 py-3 text-center text-xs text-red-600">{searchError}</p>
          ) : loading && results.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-4 text-xs text-slate-500">
              <Loader2 className="size-3.5 animate-spin" /> Searching learners…
            </div>
          ) : results.length === 0 ? (
            <p className="px-3 py-3 text-center text-xs text-slate-500">No matching learners found.</p>
          ) : (
            results.map((student) => {
              const selected = value?._id === student._id;
              return (
                <button
                  key={student._id}
                  type="button"
                  onClick={() => handleChoose(student)}
                  className={`flex w-full flex-col rounded-md px-3 py-2 text-left text-sm transition-colors hover:bg-slate-50 ${
                    selected ? 'bg-emerald-50 text-emerald-900' : 'text-slate-900'
                  }`}
                >
                  <span className="truncate font-medium">
                    {[student.firstName, student.middleName, student.lastName].filter(Boolean).join(' ')}
                  </span>
                  <span className="text-xs text-slate-500">
                    <span className="font-mono">{student.admissionNumber}</span>
                    {student.currentGradeId?.name ? ` · ${student.currentGradeId.name}` : ''}
                    {student.currentStreamId?.name ? ` ${student.currentStreamId.name}` : ''}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
