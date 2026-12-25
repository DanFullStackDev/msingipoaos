'use client';

import Link from 'next/link';
import { ArrowRight, Building2, GraduationCap, Layers } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { LEVEL_LABELS, ROLE_LABELS } from '@/types';
import { useAuthStore } from '@/store/authStore';

export default function DashboardHome() {
  const { user, school } = useAuthStore();
  if (!user) return null;
  const isSuper = user.role === 'SUPER_ADMIN';

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900">Welcome, {user.firstName} 👋</h2>
        <p className="mt-1 text-sm text-slate-500">
          {isSuper
            ? 'Manage schools onboarded onto the MsingiPoaOS platform.'
            : `You are signed in as ${ROLE_LABELS[user.role]} at ${school?.name ?? 'your school'}.`}
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card className="bg-white">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <GraduationCap className="size-4 text-primary" /> Your account
            </CardTitle>
            <CardDescription>{user.email}</CardDescription>
          </CardHeader>
          <CardContent>
            <Badge className="bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200">{ROLE_LABELS[user.role]}</Badge>
          </CardContent>
        </Card>

        {isSuper ? (
          <Card className="bg-white">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Building2 className="size-4 text-primary" /> Schools
              </CardTitle>
              <CardDescription>Onboard new schools and review existing tenants.</CardDescription>
            </CardHeader>
            <CardContent>
              <Link
                href="/dashboard/schools"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-emerald-700 hover:underline"
              >
                Open schools <ArrowRight className="size-4" />
              </Link>
            </CardContent>
          </Card>
        ) : (
          <Card className="bg-white">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Layers className="size-4 text-primary" /> Levels offered
              </CardTitle>
              <CardDescription>{school?.name}</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              {school?.levelsOffered.map((l) => (
                <Badge key={l} variant="secondary">
                  {LEVEL_LABELS[l]}
                </Badge>
              ))}
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
