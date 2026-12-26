export const ROLES = [
  'SUPER_ADMIN',
  'SCHOOL_ADMIN',
  'DEPUTY_HEAD',
  'BURSAR',
  'CLASS_TEACHER',
  'SUBJECT_TEACHER',
  'PARENT',
] as const;
export type Role = (typeof ROLES)[number];

/** School-level offering (what a school onboards with). */
export const SCHOOL_LEVELS = ['PRE_PRIMARY', 'PRIMARY', 'JUNIOR_SCHOOL'] as const;
export type SchoolLevel = (typeof SCHOOL_LEVELS)[number];

export const SUBSCRIPTION_STATUSES = ['TRIAL', 'ACTIVE', 'SUSPENDED'] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

/** Roles that may read academic structure (all school staff; not PARENT / SUPER_ADMIN). */
export const STAFF_ROLES: Role[] = ['SCHOOL_ADMIN', 'DEPUTY_HEAD', 'BURSAR', 'CLASS_TEACHER', 'SUBJECT_TEACHER'];
/** Roles that may modify academic structure. */
export const ACADEMIC_WRITE_ROLES: Role[] = ['SCHOOL_ADMIN', 'DEPUTY_HEAD'];

export const CREATABLE_STAFF_ROLES = ['DEPUTY_HEAD', 'BURSAR', 'CLASS_TEACHER', 'SUBJECT_TEACHER'] as const;
export type CreatableStaffRole = (typeof CREATABLE_STAFF_ROLES)[number];

export const TEACHER_ROLES = ['CLASS_TEACHER', 'SUBJECT_TEACHER'] as const;

export const GENDERS = ['MALE', 'FEMALE'] as const;
export type Gender = (typeof GENDERS)[number];

export const BOARDING_STATUSES = ['DAY', 'BOARDING'] as const;
export type BoardingStatus = (typeof BOARDING_STATUSES)[number];

export const STUDENT_STATUSES = ['ACTIVE', 'TRANSFERRED', 'GRADUATED', 'SUSPENDED'] as const;
export type StudentStatus = (typeof STUDENT_STATUSES)[number];

export const GUARDIAN_RELATIONSHIPS = ['FATHER', 'MOTHER', 'GUARDIAN'] as const;
export type GuardianRelationship = (typeof GUARDIAN_RELATIONSHIPS)[number];

export * from './cbe';
