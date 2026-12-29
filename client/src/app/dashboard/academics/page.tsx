'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CalendarDays } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AcademicYearsTab } from '@/components/academics/AcademicYearsTab';
import { GradesStreamsTab } from '@/components/academics/GradesStreamsTab';
import { LearningAreasTab } from '@/components/academics/LearningAreasTab';
import { useAcademicStore } from '@/store/academicStore';
import { useAuthStore } from '@/store/authStore';
import type { Role } from '@/types';

const ALLOWED_ROLES: Role[] = ['SCHOOL_ADMIN', 'DEPUTY_HEAD', 'CLASS_TEACHER', 'SUBJECT_TEACHER'];

export default function AcademicsPage() {
  const router = useRouter();
  const role = useAuthStore((s) => s.user?.role);
  const academic = useAcademicStore();
  const [seedVersion, setSeedVersion] = useState(0);

  useEffect(() => {
    if (role && !ALLOWED_ROLES.includes(role)) {
      router.replace('/dashboard');
    }
  }, [role, router]);

  if (!role || !ALLOWED_ROLES.includes(role)) return null;

  const canWrite = role === 'SCHOOL_ADMIN' || role === 'DEPUTY_HEAD';
  const canSeed = role === 'SCHOOL_ADMIN';
  const canDelete = role === 'SCHOOL_ADMIN';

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
          <AcademicYearsTab canWrite={canWrite} canDelete={canDelete} />
        </TabsContent>
        <TabsContent value="grades" keepMounted>
          <GradesStreamsTab
            canWrite={canWrite}
            canSeed={canSeed}
            canDelete={canDelete}
            onSeeded={() => setSeedVersion((v) => v + 1)}
          />
        </TabsContent>
        <TabsContent value="learning-areas" keepMounted>
          <LearningAreasTab canWrite={canWrite} canDelete={canDelete} refreshToken={seedVersion} />
        </TabsContent>
      </Tabs>
    </div>
  );
}
