'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { AdminFinanceView } from '@/components/finance/AdminFinanceView';
import { ParentFinanceView } from '@/components/finance/ParentFinanceView';
import { useAuthStore } from '@/store/authStore';
import { FINANCE_ACCESS_ROLES } from '@/types';

export default function FinancePage() {
  const router = useRouter();
  const role = useAuthStore((s) => s.user?.role);

  useEffect(() => {
    if (role && !FINANCE_ACCESS_ROLES.includes(role)) {
      router.replace('/dashboard');
    }
  }, [role, router]);

  if (!role || !FINANCE_ACCESS_ROLES.includes(role)) return null;

  return role === 'PARENT' ? <ParentFinanceView /> : <AdminFinanceView />;
}
