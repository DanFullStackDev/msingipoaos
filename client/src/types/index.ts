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

// ---------------------------------------------------------------- Sprint 2: Academics

export type CurriculumLevel = 'PRE_PRIMARY' | 'LOWER_PRIMARY' | 'UPPER_PRIMARY' | 'JUNIOR_SCHOOL';
export const CURRICULUM_LEVELS: CurriculumLevel[] = ['PRE_PRIMARY', 'LOWER_PRIMARY', 'UPPER_PRIMARY', 'JUNIOR_SCHOOL'];
export const CURRICULUM_LEVEL_LABELS: Record<CurriculumLevel, string> = {
  PRE_PRIMARY: 'Pre-Primary',
  LOWER_PRIMARY: 'Lower Primary',
  UPPER_PRIMARY: 'Upper Primary',
  JUNIOR_SCHOOL: 'Junior School',
};
export const CURRICULUM_LEVEL_HINTS: Record<CurriculumLevel, string> = {
  PRE_PRIMARY: 'PP1 – PP2',
  LOWER_PRIMARY: 'Grade 1 – 3',
  UPPER_PRIMARY: 'Grade 4 – 6',
  JUNIOR_SCHOOL: 'Grade 7 – 9',
};

export type TermName = 'Term 1' | 'Term 2' | 'Term 3';
export const TERM_NAMES: TermName[] = ['Term 1', 'Term 2', 'Term 3'];

export interface Term {
  name: TermName;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
}

export interface AcademicYear {
  _id: string;
  name: string;
  isCurrent: boolean;
  terms: Term[];
  status: 'ACTIVE' | 'ARCHIVED';
  createdAt: string;
}

export interface CurrentAcademicContext {
  year: { _id: string; name: string } | null;
  term: Term | null;
}

export interface Grade {
  _id: string;
  name: string;
  order: number;
  level: CurriculumLevel;
}

export interface TeacherOption {
  _id: string;
  firstName: string;
  lastName: string;
  role: Role;
}

export interface Stream {
  _id: string;
  gradeId: string;
  name: string;
  capacity: number;
  classTeacher: { _id: string; firstName: string; lastName: string } | null;
}

export interface Strand {
  _id: string;
  name: string;
  subStrands: string[];
}

export interface LearningArea {
  _id: string;
  name: string;
  code: string;
  level: CurriculumLevel;
  isCore: boolean;
  strands: Strand[];
}

export interface SeedCbeResult {
  grades: { created: number; alreadyExisted: number };
  learningAreas: { created: number; alreadyExisted: number };
}

export interface YearPayload {
  name: string;
  terms: { name: TermName; startDate: string; endDate: string }[];
}
