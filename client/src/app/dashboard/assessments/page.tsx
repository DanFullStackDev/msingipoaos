'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ParentAssessmentsView } from '@/components/assessments/ParentAssessmentsView';
import { StaffAssessmentsView } from '@/components/assessments/StaffAssessmentsView';
import { useAuthStore } from '@/store/authStore';
import { ASSESSMENT_ACCESS_ROLES } from '@/types';

export default function AssessmentsPage() {
  const router = useRouter();
  const role = useAuthStore((s) => s.user?.role);

  useEffect(() => {
    if (role && !ASSESSMENT_ACCESS_ROLES.includes(role)) {
      router.replace('/dashboard');
    }
  }, [role, router]);

  if (!role || !ASSESSMENT_ACCESS_ROLES.includes(role)) return null;

  return role === 'PARENT' ? <ParentAssessmentsView /> : <StaffAssessmentsView />;
}
