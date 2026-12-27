'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { ParentAttendanceView } from '@/components/attendance/ParentAttendanceView';
import { StaffAttendanceView } from '@/components/attendance/StaffAttendanceView';
import { useAuthStore } from '@/store/authStore';
import { ATTENDANCE_ACCESS_ROLES } from '@/types';

export default function AttendancePage() {
  const router = useRouter();
  const role = useAuthStore((s) => s.user?.role);

  useEffect(() => {
    if (role && !ATTENDANCE_ACCESS_ROLES.includes(role)) {
      router.replace('/dashboard');
    }
  }, [role, router]);

  if (!role || !ATTENDANCE_ACCESS_ROLES.includes(role)) return null;

  return role === 'PARENT' ? <ParentAttendanceView /> : <StaffAttendanceView />;
}
