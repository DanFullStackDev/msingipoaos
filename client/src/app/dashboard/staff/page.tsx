'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { StaffDirectoryTab } from '@/components/staff/StaffDirectoryTab';
import { TeacherAssignmentsTab } from '@/components/staff/TeacherAssignmentsTab';
import { useAuthStore } from '@/store/authStore';
import type { Role } from '@/types';

const ALLOWED_ROLES: Role[] = ['SCHOOL_ADMIN', 'DEPUTY_HEAD'];

export default function StaffPage() {
  const router = useRouter();
  const role = useAuthStore((s) => s.user?.role);

  useEffect(() => {
    if (role && !ALLOWED_ROLES.includes(role)) {
      router.replace('/dashboard');
    }
  }, [role, router]);

  if (!role || !ALLOWED_ROLES.includes(role)) return null;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Staff</h2>
        <p className="mt-1 text-sm text-slate-500">
          Manage school staff accounts and assign Subject &amp; Class Teachers to streams and CBE learning areas.
        </p>
      </div>

      <Tabs defaultValue="directory" className="space-y-4">
        <TabsList className="h-10 w-full justify-start overflow-x-auto p-1 sm:w-fit">
          <TabsTrigger value="directory" className="px-3">
            Staff Directory
          </TabsTrigger>
          <TabsTrigger value="assignments" className="px-3">
            Subject Teacher Assignments
          </TabsTrigger>
        </TabsList>

        <TabsContent value="directory">
          <StaffDirectoryTab />
        </TabsContent>
        <TabsContent value="assignments">
          <TeacherAssignmentsTab />
        </TabsContent>
      </Tabs>
    </div>
  );
}
