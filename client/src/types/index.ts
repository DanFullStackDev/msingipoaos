export type Role =
  | 'SUPER_ADMIN'
  | 'SCHOOL_ADMIN'
  | 'DEPUTY_HEAD'
  | 'BURSAR'
  | 'CLASS_TEACHER'
  | 'SUBJECT_TEACHER'
  | 'PARENT';

export type SchoolLevel = 'PRE_PRIMARY' | 'PRIMARY' | 'JUNIOR_SCHOOL';
export type SubscriptionStatus = 'TRIAL' | 'ACTIVE' | 'SUSPENDED';

export const ROLE_LABELS: Record<Role, string> = {
  SUPER_ADMIN: 'Super Admin',
  SCHOOL_ADMIN: 'School Admin',
  DEPUTY_HEAD: 'Deputy Head',
  BURSAR: 'Bursar',
  CLASS_TEACHER: 'Class Teacher',
  SUBJECT_TEACHER: 'Subject Teacher',
  PARENT: 'Parent',
};

export const LEVEL_LABELS: Record<SchoolLevel, string> = {
  PRE_PRIMARY: 'Pre-Primary',
  PRIMARY: 'Primary',
  JUNIOR_SCHOOL: 'Junior School',
};

export interface AuthUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  role: Role;
  schoolId: string | null;
  lastLogin: string | null;
}

export interface SchoolSummary {
  id: string;
  name: string;
  slug: string;
  code: string;
  logoUrl: string | null;
  levelsOffered: SchoolLevel[];
  subscriptionStatus: SubscriptionStatus;
}

/** Full school document as returned by GET /schools */
export interface School {
  _id: string;
  name: string;
  slug: string;
  code: string;
  email?: string;
  phone?: string;
  address?: string;
  logoUrl?: string;
  levelsOffered: SchoolLevel[];
  subscriptionStatus: SubscriptionStatus;
  paystackSubaccountCode?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ApiEnvelope<T> {
  success: boolean;
  message?: string;
  data: T;
}

export interface LoginResponse {
  token: string;
  user: AuthUser;
  school: SchoolSummary | null;
}

export interface OnboardSchoolPayload {
  name: string;
  code: string;
  email?: string;
  phone?: string;
  address?: string;
  levelsOffered: SchoolLevel[];
  admin: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    password: string;
  };
}
