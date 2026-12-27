import {
  CalendarCheck2,
  ClipboardCheck,
  LayoutDashboard,
  Library,
  Megaphone,
  School,
  UserCog,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import type { Role } from '@/types';

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** If omitted, visible to every authenticated role. */
  roles?: Role[];
}

export const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', href: '/dashboard', icon: LayoutDashboard },
  { label: 'Schools', href: '/dashboard/schools', icon: School, roles: ['SUPER_ADMIN'] },
  {
    label: 'Academics',
    href: '/dashboard/academics',
    icon: Library,
    roles: ['SCHOOL_ADMIN', 'DEPUTY_HEAD', 'CLASS_TEACHER', 'SUBJECT_TEACHER'],
  },
  {
    label: 'Staff',
    href: '/dashboard/staff',
    icon: UserCog,
    roles: ['SCHOOL_ADMIN', 'DEPUTY_HEAD'],
  },
  {
    label: 'Students',
    href: '/dashboard/students',
    icon: Users,
    roles: ['SCHOOL_ADMIN', 'DEPUTY_HEAD', 'BURSAR', 'CLASS_TEACHER', 'SUBJECT_TEACHER'],
  },
  {
    label: 'Attendance',
    href: '/dashboard/attendance',
    icon: CalendarCheck2,
    roles: ['SCHOOL_ADMIN', 'DEPUTY_HEAD', 'CLASS_TEACHER', 'SUBJECT_TEACHER', 'PARENT'],
  },
  {
    label: 'Assessments',
    href: '/dashboard/assessments',
    icon: ClipboardCheck,
    roles: ['SCHOOL_ADMIN', 'DEPUTY_HEAD', 'CLASS_TEACHER', 'SUBJECT_TEACHER', 'PARENT'],
  },
  {
    label: 'Finance',
    href: '/dashboard/finance',
    icon: Wallet,
    roles: ['SCHOOL_ADMIN', 'BURSAR', 'PARENT'],
  },
  {
    label: 'Announcements',
    href: '/dashboard/announcements',
    icon: Megaphone,
    roles: ['SCHOOL_ADMIN', 'DEPUTY_HEAD', 'BURSAR', 'CLASS_TEACHER', 'SUBJECT_TEACHER', 'PARENT'],
  },
];

export const navForRole = (role: Role) => NAV_ITEMS.filter((i) => !i.roles || i.roles.includes(role));
