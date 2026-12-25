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
