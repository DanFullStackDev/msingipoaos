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

export const FINANCE_ADMIN_ROLES: Role[] = ['SCHOOL_ADMIN', 'BURSAR'];
export const FINANCE_ACCESS_ROLES: Role[] = ['SCHOOL_ADMIN', 'BURSAR', 'PARENT'];

export const FEE_BOARDING_SCOPES = ['DAY', 'BOARDING', 'ALL'] as const;
export type FeeBoardingScope = (typeof FEE_BOARDING_SCOPES)[number];

export const INVOICE_CATEGORIES = ['TERM_FEE', 'EXTRA_FEE'] as const;
export type InvoiceCategory = (typeof INVOICE_CATEGORIES)[number];

export const PAYMENT_ACCOUNT_TYPES = ['MPESA_PAYBILL', 'MPESA_TILL', 'BANK', 'OTHER'] as const;
export type PaymentAccountType = (typeof PAYMENT_ACCOUNT_TYPES)[number];

export const EXTRA_FEE_TARGETS = ['SCHOOL', 'LEVEL', 'GRADE', 'STREAM', 'STUDENTS'] as const;
export type ExtraFeeTargetType = (typeof EXTRA_FEE_TARGETS)[number];

export const INVOICE_STATUSES = ['UNPAID', 'PARTIAL', 'PAID', 'VOID'] as const;
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number];

export const PAYMENT_METHODS = ['PAYSTACK', 'MPESA_MANUAL', 'BANK_TRANSFER', 'CASH', 'CHEQUE'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const MANUAL_PAYMENT_METHODS = ['MPESA_MANUAL', 'BANK_TRANSFER', 'CASH', 'CHEQUE'] as const;
export type ManualPaymentMethod = (typeof MANUAL_PAYMENT_METHODS)[number];

export const PAYMENT_STATUSES = ['PENDING', 'SUCCESS', 'FAILED', 'NEEDS_REVIEW', 'REVERSED'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const ASSESSMENT_STAFF_ROLES: Role[] = [
  'SCHOOL_ADMIN',
  'DEPUTY_HEAD',
  'CLASS_TEACHER',
  'SUBJECT_TEACHER',
];
export const ASSESSMENT_ACCESS_ROLES: Role[] = [
  'SCHOOL_ADMIN',
  'DEPUTY_HEAD',
  'CLASS_TEACHER',
  'SUBJECT_TEACHER',
  'PARENT',
];
export const REPORT_REMARK_ROLES: Role[] = [
  'SCHOOL_ADMIN',
  'DEPUTY_HEAD',
  'CLASS_TEACHER',
  'SUBJECT_TEACHER',
];

export const ATTENDANCE_SESSIONS = ['DAILY', 'LESSON'] as const;
export type AttendanceSession = (typeof ATTENDANCE_SESSIONS)[number];

export const ATTENDANCE_STATUSES = ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const ATTENDANCE_STAFF_ROLES: Role[] = [
  'SCHOOL_ADMIN',
  'DEPUTY_HEAD',
  'CLASS_TEACHER',
  'SUBJECT_TEACHER',
];
export const ATTENDANCE_ACCESS_ROLES: Role[] = [
  'SCHOOL_ADMIN',
  'DEPUTY_HEAD',
  'CLASS_TEACHER',
  'SUBJECT_TEACHER',
  'PARENT',
];

export const ANNOUNCEMENT_AUDIENCES = ['ALL', 'STAFF', 'PARENTS'] as const;
export type AnnouncementAudience = (typeof ANNOUNCEMENT_AUDIENCES)[number];

export const ANNOUNCEMENT_LEVELS = [
  'ALL',
  'PRE_PRIMARY',
  'LOWER_PRIMARY',
  'UPPER_PRIMARY',
  'JUNIOR_SCHOOL',
] as const;
export type AnnouncementTargetLevel = (typeof ANNOUNCEMENT_LEVELS)[number];

export const SCHOOL_ALL_ROLES: Role[] = [
  'SCHOOL_ADMIN',
  'DEPUTY_HEAD',
  'BURSAR',
  'CLASS_TEACHER',
  'SUBJECT_TEACHER',
  'PARENT',
];

export * from './cbe';
