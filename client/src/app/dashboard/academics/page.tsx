'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarDays } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AcademicYearsTab } from '@/components/academics/AcademicYearsTab';
import { GradesStreamsTab } from '@/components/academics/GradesStreamsTab';
import { LearningAreasTab } from '@/components/academics/LearningAreasTab';
import { SetupChecklist } from '@/components/academics/SetupChecklist';
import { SetupWizardDialog } from '@/components/academics/SetupWizardDialog';
import { TermTransitionBanner } from '@/components/academics/TermTransitionBanner';
import { useAsync } from '@/hooks/useAsync';
import { academicsApi } from '@/lib/api';
import { useAcademicStore } from '@/store/academicStore';
import { useAuthStore } from '@/store/authStore';
import type { Role } from '@/types';

const ALLOWED_ROLES: Role[] = ['SCHOOL_ADMIN', 'DEPUTY_HEAD', 'CLASS_TEACHER', 'SUBJECT_TEACHER'];

export default function AcademicsPage() {
  const router = useRouter();
  const role = useAuthStore((s) => s.user?.role);
  const token = useAuthStore((s) => s.token);
  const academic = useAcademicStore();
  const [refreshVersion, setRefreshVersion] = useState(0);
  const [wizardOpen, setWizardOpen] = useState(false);

  const canWrite = role === 'SCHOOL_ADMIN' || role === 'DEPUTY_HEAD';
  const canSeed = role === 'SCHOOL_ADMIN';
  const canDelete = role === 'SCHOOL_ADMIN';
  const shouldLoadChecklist = Boolean(token && canWrite);

  useEffect(() => {
    if (role && !ALLOWED_ROLES.includes(role)) {
      router.replace('/dashboard');
    }
  }, [role, router]);

  const checklistFetcher = useCallback(async () => {
    void refreshVersion;
    const [years, grades, streams, learningAreas] = await Promise.all([
      academicsApi.listYears(),
      academicsApi.listGrades(),
      academicsApi.listStreams(),
      academicsApi.listLearningAreas({ includeStrands: false }),
    ]);
    const hasActiveYear = years.some((y) => y.isCurrent && y.terms.some((t) => t.isCurrent));
    const hasGradesAndAreas = grades.length > 0 && learningAreas.length > 0;
    const streamGradeIds = new Set(streams.map((s) => s.gradeId));
    const allGradesHaveStreams = grades.length > 0 && grades.every((g) => streamGradeIds.has(g._id));
    return { hasActiveYear, hasGradesAndAreas, allGradesHaveStreams };
  }, [refreshVersion]);

  const { data: checklistStatus } = useAsync(checklistFetcher, shouldLoadChecklist);

  const bumpRefresh = useCallback(() => {
    setRefreshVersion((v) => v + 1);
  }, []);

  if (!role || !ALLOWED_ROLES.includes(role)) return null;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Academics</h2>
          <p className="mt-1 text-sm text-slate-500">
            Manage academic years, terms, grades, streams, and CBE learning areas.
          </p>
        </div>

        {/* Topbar hides this badge below sm; show it in the page header on mobile */}
        {academic.loaded && academic.current?.year && (
          <Badge className="w-fit bg-emerald-500 text-white sm:hidden">
            <CalendarDays /> {academic.current.year.name}
            {academic.current.term ? ` · ${academic.current.term.name}` : ''}
          </Badge>
        )}
      </div>

      <TermTransitionBanner onSwitched={bumpRefresh} />

      {canWrite && checklistStatus && (
        <SetupChecklist status={checklistStatus} onLaunchWizard={() => setWizardOpen(true)} />
      )}

      <Tabs defaultValue="years" className="space-y-4">
        <TabsList className="h-10 w-full justify-start overflow-x-auto p-1 sm:w-fit">
          <TabsTrigger value="years" className="px-3">
            Years &amp; Terms
          </TabsTrigger>
          <TabsTrigger value="grades" className="px-3">
            Grades &amp; Streams
          </TabsTrigger>
          <TabsTrigger value="learning-areas" className="px-3">
            CBE Learning Areas
          </TabsTrigger>
        </TabsList>

        <TabsContent value="years" keepMounted>
          <AcademicYearsTab
            canWrite={canWrite}
            canDelete={canDelete}
            refreshToken={refreshVersion}
            onChanged={bumpRefresh}
          />
        </TabsContent>
        <TabsContent value="grades" keepMounted>
          <GradesStreamsTab
            canWrite={canWrite}
            canSeed={canSeed}
            canDelete={canDelete}
            refreshToken={refreshVersion}
            onChanged={bumpRefresh}
          />
        </TabsContent>
        <TabsContent value="learning-areas" keepMounted>
          <LearningAreasTab
            canWrite={canWrite}
            canSeed={canSeed}
            canDelete={canDelete}
            refreshToken={refreshVersion}
            onSeeded={bumpRefresh}
          />
        </TabsContent>
      </Tabs>

      {canWrite && checklistStatus && (
        <SetupWizardDialog
          open={wizardOpen}
          onOpenChange={setWizardOpen}
          canSeed={canSeed}
          status={checklistStatus}
          onCompleted={bumpRefresh}
        />
      )}
    </div>
  );
}
