'use client';

import { useState } from 'react';
import { CheckCircle2, Layers, Loader2, Pencil, Plus, Sparkles, Trash2, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { academicsApi, getErrorMessage } from '@/lib/api';
import { CURRICULUM_LEVEL_LABELS, type LearningArea, type Strand } from '@/types';
import { ConfirmDialog, ErrorAlert, FieldError } from './shared';

function parseSubStrands(raw: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

export function StrandsSheet({
  learningArea,
  open,
  onOpenChange,
  canWrite,
  onUpdated,
}: {
  learningArea: LearningArea | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canWrite: boolean;
  onUpdated: (updated: LearningArea) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto bg-white sm:max-w-lg">
        {open && learningArea && (
          <StrandsSheetBody
            key={learningArea._id}
            learningArea={learningArea}
            canWrite={canWrite}
            onUpdated={onUpdated}
          />
        )}
      </SheetContent>
    </Sheet>
  );
}

function StrandsSheetBody({
  learningArea,
  canWrite,
  onUpdated,
}: {
  learningArea: LearningArea;
  canWrite: boolean;
  onUpdated: (updated: LearningArea) => void;
}) {
  const [newName, setNewName] = useState('');
  const [newSubStrands, setNewSubStrands] = useState('');
  const [newNameError, setNewNameError] = useState<string | undefined>();
  const [adding, setAdding] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editSubStrands, setEditSubStrands] = useState('');
  const [editNameError, setEditNameError] = useState<string | undefined>();
  const [savingId, setSavingId] = useState<string | null>(null);
  const [seedingStrands, setSeedingStrands] = useState(false);
  const [seedNotice, setSeedNotice] = useState<string | null>(null);
  const [toDeleteStrand, setToDeleteStrand] = useState<Strand | null>(null);

  const [error, setError] = useState<string | null>(null);

  async function handleSeedStarters() {
    setSeedingStrands(true);
    setError(null);
    setSeedNotice(null);
    try {
      const res = await academicsApi.seedLearningAreaStrands(learningArea._id);
      onUpdated(res.data.learningArea);
      setSeedNotice(res.message);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSeedingStrands(false);
    }
  }

  function startEdit(strand: Strand) {
    setEditingId(strand._id);
    setEditName(strand.name);
    setEditSubStrands(strand.subStrands.join('\n'));
    setEditNameError(undefined);
    setError(null);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditName('');
    setEditSubStrands('');
    setEditNameError(undefined);
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = newName.trim();
    if (!trimmed) {
      setNewNameError('Strand name is required');
      return;
    }
    setNewNameError(undefined);
    setAdding(true);
    try {
      const updated = await academicsApi.addStrand(learningArea._id, {
        name: trimmed,
        subStrands: parseSubStrands(newSubStrands),
      });
      onUpdated(updated);
      setNewName('');
      setNewSubStrands('');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setAdding(false);
    }
  }

  async function handleSaveEdit(e: React.FormEvent, strandId: string) {
    e.preventDefault();
    setError(null);
    const trimmed = editName.trim();
    if (!trimmed) {
      setEditNameError('Strand name is required');
      return;
    }
    setEditNameError(undefined);
    setSavingId(strandId);
    try {
      const updated = await academicsApi.updateStrand(learningArea._id, strandId, {
        name: trimmed,
        subStrands: parseSubStrands(editSubStrands),
      });
      onUpdated(updated);
      cancelEdit();
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSavingId(null);
    }
  }

  async function confirmDeleteStrand(strandId: string) {
    setError(null);
    const updated = await academicsApi.deleteStrand(learningArea._id, strandId);
    onUpdated(updated);
    if (editingId === strandId) cancelEdit();
  }

  const strandCount = learningArea.strands.length;

  return (
    <>
      <SheetHeader className="border-b border-slate-100 pb-4 pr-12">
        <div className="flex flex-wrap items-center gap-2">
          <SheetTitle className="text-lg font-semibold text-slate-900">{learningArea.name}</SheetTitle>
          <Badge variant="outline" className="font-mono text-xs">
            {learningArea.code}
          </Badge>
        </div>
        <SheetDescription className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span>{CURRICULUM_LEVEL_LABELS[learningArea.level]}</span>
          <span>•</span>
          <span>
            {strandCount} strand{strandCount === 1 ? '' : 's'}
          </span>
        </SheetDescription>
      </SheetHeader>

      <div className="flex flex-1 flex-col gap-5 p-4">
        <ErrorAlert message={error} />
        {seedNotice && (
          <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs font-medium text-emerald-800">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" /> {seedNotice}
          </div>
        )}

        {canWrite && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-200 bg-emerald-50/50 p-3">
            <p className="text-xs text-emerald-900">
              Load missing official KICD starter strands without overwriting your custom strands.
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-100"
              disabled={seedingStrands}
              onClick={() => void handleSeedStarters()}
            >
              {seedingStrands ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
              Load KICD Starter Strands
            </Button>
          </div>
        )}

        {canWrite && (
          <form onSubmit={handleAdd} className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-3.5" noValidate>
            <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wide text-slate-600 uppercase">
              <Plus className="size-3.5 text-primary" /> Add new strand
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-strand-name">Strand name</Label>
              <Input
                id="new-strand-name"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="e.g. Numbers"
                className="h-9 bg-white"
              />
              <FieldError message={newNameError} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-strand-subs">Sub-strands (one per line)</Label>
              <Textarea
                id="new-strand-subs"
                value={newSubStrands}
                onChange={(e) => setNewSubStrands(e.target.value)}
                placeholder={'Whole Numbers\nAddition\nSubtraction'}
                className="min-h-20 bg-white text-sm"
              />
            </div>
            <Button type="submit" size="sm" className="h-9 font-semibold" disabled={adding}>
              {adding ? <Loader2 className="size-3.5 animate-spin" /> : <Plus className="size-3.5" />}
              {adding ? 'Adding…' : 'Add strand'}
            </Button>
          </form>
        )}

        <div className="space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold tracking-wide text-slate-500 uppercase">
            <Layers className="size-3.5" /> Existing strands ({strandCount})
          </div>

          {strandCount === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-200 px-4 py-8 text-center">
              <p className="text-sm font-medium text-slate-700">No strands added yet</p>
              <p className="mt-1 text-xs text-slate-500">
                {canWrite
                  ? 'Use the form above to add strands and sub-strands for this learning area.'
                  : 'No curriculum strands have been configured for this learning area yet.'}
              </p>
            </div>
          ) : (
            <ul className="space-y-2.5">
              {learningArea.strands.map((strand) => {
                const isEditing = editingId === strand._id;
                const isSaving = savingId === strand._id;

                if (isEditing) {
                  return (
                    <li key={strand._id} className="rounded-lg border border-emerald-300 bg-emerald-50/40 p-3.5">
                      <form onSubmit={(e) => void handleSaveEdit(e, strand._id)} className="space-y-3" noValidate>
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-semibold tracking-wide text-emerald-800 uppercase">
                            Edit strand
                          </span>
                          <Button type="button" variant="ghost" size="icon-xs" aria-label="Cancel editing" onClick={cancelEdit}>
                            <X className="size-3.5" />
                          </Button>
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor={`edit-name-${strand._id}`}>Strand name</Label>
                          <Input
                            id={`edit-name-${strand._id}`}
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            className="h-9 bg-white"
                          />
                          <FieldError message={editNameError} />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor={`edit-subs-${strand._id}`}>Sub-strands (one per line)</Label>
                          <Textarea
                            id={`edit-subs-${strand._id}`}
                            value={editSubStrands}
                            onChange={(e) => setEditSubStrands(e.target.value)}
                            className="min-h-20 bg-white text-sm"
                          />
                        </div>
                        <div className="flex gap-2">
                          <Button type="submit" size="sm" className="h-8 font-semibold" disabled={isSaving}>
                            {isSaving && <Loader2 className="size-3.5 animate-spin" />}
                            Save strand
                          </Button>
                          <Button type="button" variant="outline" size="sm" className="h-8" onClick={cancelEdit} disabled={isSaving}>
                            Cancel
                          </Button>
                        </div>
                      </form>
                    </li>
                  );
                }

                return (
                  <li key={strand._id} className="rounded-lg border border-slate-200 bg-white p-3.5">
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <h4 className="font-medium text-slate-900">{strand.name}</h4>
                        {strand.subStrands.length === 0 ? (
                          <p className="mt-1 text-xs text-slate-400">No sub-strands yet</p>
                        ) : (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {strand.subStrands.map((sub) => (
                              <Badge key={sub} variant="secondary" className="font-normal">
                                {sub}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                      {canWrite && (
                        <div className="flex shrink-0 items-center gap-0.5">
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Edit ${strand.name}`}
                            onClick={() => startEdit(strand)}
                          >
                            <Pencil className="size-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Delete ${strand.name}`}
                            className="text-red-600 hover:text-red-700"
                            onClick={() => setToDeleteStrand(strand)}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={!!toDeleteStrand}
        onOpenChange={(open) => !open && setToDeleteStrand(null)}
        title={`Delete strand “${toDeleteStrand?.name ?? ''}”?`}
        description="Strands with linked assessments or portfolio evidence cannot be deleted. This action cannot be undone."
        onConfirm={() => confirmDeleteStrand(toDeleteStrand!._id)}
      />
    </>
  );
}
