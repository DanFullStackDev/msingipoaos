'use client';

import { useCallback, useState } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, FolderOpen, Loader2, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { ConfirmDialog, ErrorAlert, SimpleSelect } from '@/components/academics/shared';
import { StudentSearchPicker } from '@/components/students/StudentSearchPicker';
import { useAsync } from '@/hooks/useAsync';
import { assessmentsApi } from '@/lib/api';
import { formatDate } from '@/lib/format';
import type {
  AcademicYear,
  LearningArea,
  PortfolioItem,
  Role,
  Student,
} from '@/types';
import { PortfolioDialog } from './PortfolioDialog';
import { RUBRIC_BADGE_STYLES } from './rubricStyles';

const isSafeHttpUrl = (url?: string) => Boolean(url && /^https?:\/\//i.test(url.trim()));

export function PortfoliosTab({
  role,
  userId,
  years,
  learningAreas,
}: {
  role: Role;
  userId: string;
  years: AcademicYear[];
  learningAreas: LearningArea[];
}) {
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [laFilter, setLaFilter] = useState('ALL');
  const [page, setPage] = useState(1);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [toDelete, setToDelete] = useState<PortfolioItem | null>(null);

  const itemsFetcher = useCallback(
    () =>
      assessmentsApi.listPortfolios({
        studentId: selectedStudent?._id,
        learningAreaId: laFilter === 'ALL' ? undefined : laFilter,
        page,
        limit: 24,
      }),
    [selectedStudent, laFilter, page],
  );
  const { data, loading, error, reload } = useAsync(itemsFetcher);

  const list = data?.items ?? [];
  const pagination = data?.pagination ?? { page: 1, limit: 24, total: 0, totalPages: 1 };
  const isAdminOrDeputy = role === 'SCHOOL_ADMIN' || role === 'DEPUTY_HEAD';

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <div className="w-72">
            <StudentSearchPicker
              allowAll
              value={selectedStudent}
              onSelect={(s) => {
                setSelectedStudent(s);
                setPage(1);
              }}
              placeholder="All learners (search)…"
            />
          </div>
          <div className="w-56">
            <SimpleSelect
              value={laFilter}
              onValueChange={(v) => {
                setLaFilter(v);
                setPage(1);
              }}
              options={[
                { value: 'ALL', label: 'All learning areas' },
                ...learningAreas.map((la) => ({ value: la._id, label: `${la.name} (${la.code})` })),
              ]}
            />
          </div>
        </div>

        <Button className="h-10 self-start font-semibold sm:self-auto" onClick={() => setDialogOpen(true)}>
          <Plus className="size-4" /> Add Portfolio Item
        </Button>
      </div>

      <ErrorAlert message={error} />

      {loading && !data ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
          <Loader2 className="size-4 animate-spin" /> Loading portfolio items…
        </div>
      ) : list.length === 0 ? (
        <Card className="items-center gap-2 bg-white px-6 py-14 text-center">
          <FolderOpen className="size-8 text-slate-300" />
          <p className="font-medium text-slate-900">No portfolio evidence yet</p>
          <p className="max-w-md text-sm text-slate-500">
            Capture learner projects, practical models, and Community Service Learning (CSL) evidence.
          </p>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {list.map((item) => {
            const s = item.studentId;
            const studentName = s
              ? [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ')
              : 'Learner';
            const canDelete = isAdminOrDeputy || item.uploadedBy?._id === userId;

            return (
              <Card key={item._id} className="flex flex-col gap-3 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <h3 className="font-semibold text-slate-900">{item.title}</h3>
                    <p className="text-xs text-slate-500">
                      {studentName}
                      {s?.currentGradeId?.name ? ` · ${s.currentGradeId.name}` : ''}
                      {s?.currentStreamId?.name ? ` ${s.currentStreamId.name}` : ''}
                    </p>
                  </div>
                  {item.rubric && (
                    <Badge className={RUBRIC_BADGE_STYLES[item.rubric]}>{item.rubric}</Badge>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {item.learningAreaId && (
                    <Badge variant="secondary">{item.learningAreaId.name}</Badge>
                  )}
                  {item.strandName && <Badge variant="outline">{item.strandName}</Badge>}
                  <Badge variant="outline" className="text-xs text-slate-500">
                    {item.academicYearId?.name ?? ''} {item.termName}
                  </Badge>
                </div>

                {item.description && (
                  <p className="line-clamp-3 text-sm text-slate-600">{item.description}</p>
                )}

                <div className="mt-auto flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
                  <span className="text-[11px] text-slate-400">{formatDate(item.createdAt)}</span>
                  <div className="flex items-center gap-1">
                    {isSafeHttpUrl(item.evidenceUrl) && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 gap-1"
                        nativeButton={false}
                        render={<a href={item.evidenceUrl} target="_blank" rel="noopener noreferrer" />}
                      >
                        <ExternalLink className="size-3.5 text-primary" /> Evidence
                      </Button>
                    )}
                    {canDelete && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Delete portfolio item"
                        className="text-red-600 hover:text-red-700"
                        onClick={() => setToDelete(item)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {pagination.totalPages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600">
          <span>
            Page <strong>{pagination.page}</strong> of <strong>{pagination.totalPages}</strong> (
            {pagination.total} item{pagination.total === 1 ? '' : 's'})
          </span>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={pagination.page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              <ChevronLeft className="size-4" /> Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={pagination.page >= pagination.totalPages || loading}
              onClick={() => setPage((p) => p + 1)}
            >
              Next <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      )}

      <PortfolioDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        years={years}
        learningAreas={learningAreas}
        onCreated={reload}
      />

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(open) => !open && setToDelete(null)}
        title={`Delete “${toDelete?.title ?? ''}”?`}
        description="This removes the portfolio evidence permanently."
        onConfirm={async () => {
          await assessmentsApi.deletePortfolio(toDelete!._id);
          reload();
        }}
      />
    </div>
  );
}
