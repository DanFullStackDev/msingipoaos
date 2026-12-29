'use client';

import { useCallback } from 'react';
import { Loader2 } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ErrorAlert } from '@/components/academics/shared';
import { useAsync } from '@/hooks/useAsync';
import { academicsApi, staffApi } from '@/lib/api';
import { useAuthStore } from '@/store/authStore';
import { PortfoliosTab } from './PortfoliosTab';
import { ReportCardsTab } from './ReportCardsTab';
import { RubricGridTab } from './RubricGridTab';

export function StaffAssessmentsView() {
  const user = useAuthStore((s) => s.user);
  const role = user?.role;
  const userId = user?.id ?? '';

  const isTeacher = role === 'CLASS_TEACHER' || role === 'SUBJECT_TEACHER';

  const fetcher = useCallback(async () => {
    const [years, grades, streams, learningAreas, assignRes] = await Promise.all([
      academicsApi.listYears(),
      academicsApi.listGrades(),
      academicsApi.listStreams(),
      academicsApi.listLearningAreas(),
      isTeacher && userId
        ? staffApi.listAssignments({ teacherId: userId })
        : Promise.resolve({ academicYear: null, assignments: [] }),
    ]);
    return {
      years,
      grades,
      streams,
      learningAreas,
      assignments: assignRes.assignments,
    };
  }, [isTeacher, userId]);

  const { data, loading, error } = useAsync(fetcher, Boolean(user && role));

  if (!user || !role) return null;

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500">
        <Loader2 className="size-4 animate-spin" /> Loading CBE assessments…
      </div>
    );
  }

  const years = data?.years ?? [];
  const grades = data?.grades ?? [];
  const streams = data?.streams ?? [];
  const learningAreas = data?.learningAreas ?? [];
  const assignments = data?.assignments ?? [];

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900">CBE Assessments</h2>
        <p className="mt-1 text-sm text-slate-500">
          Enter EE/ME/AE/BE rubrics, SBA &amp; practical scores, manage learner portfolios, print CBE report cards, and export KNEC CBA CSVs.
        </p>
      </div>

      <ErrorAlert message={error} />

      <Tabs defaultValue="grid" className="space-y-4">
        <TabsList className="h-10 w-full justify-start overflow-x-auto p-1 sm:w-fit">
          <TabsTrigger value="grid" className="px-3">
            Rubric Entry Grid
          </TabsTrigger>
          <TabsTrigger value="reports" className="px-3">
            Report Cards &amp; KNEC Export
          </TabsTrigger>
          <TabsTrigger value="portfolios" className="px-3">
            Learner Portfolios
          </TabsTrigger>
        </TabsList>

        <TabsContent value="grid" keepMounted>
          <RubricGridTab
            role={role}
            userId={userId}
            years={years}
            grades={grades}
            streams={streams}
            learningAreas={learningAreas}
            assignments={assignments}
          />
        </TabsContent>

        <TabsContent value="reports" keepMounted>
          <ReportCardsTab role={role} years={years} grades={grades} streams={streams} />
        </TabsContent>

        <TabsContent value="portfolios" keepMounted>
          <PortfoliosTab
            role={role}
            userId={userId}
            years={years}
            learningAreas={learningAreas}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
