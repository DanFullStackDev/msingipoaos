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
  mustChangePassword?: boolean;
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

export interface SchoolAdminSummary {
  _id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  isActive: boolean;
  mustChangePassword: boolean;
  lastLogin: string | null;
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
  suspensionReason?: string | null;
  suspendedAt?: string | null;
  admins?: SchoolAdminSummary[];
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
  logoUrl?: string;
  levelsOffered: SchoolLevel[];
  admin: {
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
    password: string;
  };
}

export interface UpdateSchoolPayload {
  name?: string;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  logoUrl?: string | null;
  levelsOffered?: SchoolLevel[];
}

export interface UpdateSchoolStatusPayload {
  subscriptionStatus?: SubscriptionStatus;
  isActive?: boolean;
  suspensionReason?: string | null;
}

export interface ResetSchoolAdminPasswordResult {
  temporaryPassword: string;
  admin: {
    _id: string;
    firstName: string;
    lastName: string;
    email: string;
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

export const SCHOOL_LEVEL_TO_CURRICULUM_LEVELS: Record<SchoolLevel, CurriculumLevel[]> = {
  PRE_PRIMARY: ['PRE_PRIMARY'],
  PRIMARY: ['LOWER_PRIMARY', 'UPPER_PRIMARY'],
  JUNIOR_SCHOOL: ['JUNIOR_SCHOOL'],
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

export const GRADE_CATALOG_OPTIONS: { name: string; order: number; level: CurriculumLevel }[] = [
  { name: 'PP1', order: 1, level: 'PRE_PRIMARY' },
  { name: 'PP2', order: 2, level: 'PRE_PRIMARY' },
  { name: 'Grade 1', order: 3, level: 'LOWER_PRIMARY' },
  { name: 'Grade 2', order: 4, level: 'LOWER_PRIMARY' },
  { name: 'Grade 3', order: 5, level: 'LOWER_PRIMARY' },
  { name: 'Grade 4', order: 6, level: 'UPPER_PRIMARY' },
  { name: 'Grade 5', order: 7, level: 'UPPER_PRIMARY' },
  { name: 'Grade 6', order: 8, level: 'UPPER_PRIMARY' },
  { name: 'Grade 7', order: 9, level: 'JUNIOR_SCHOOL' },
  { name: 'Grade 8', order: 10, level: 'JUNIOR_SCHOOL' },
  { name: 'Grade 9', order: 11, level: 'JUNIOR_SCHOOL' },
];

export interface SuggestedTerm {
  name: TermName;
  startDate: string;
  endDate: string;
}

export interface CurrentAcademicContext {
  year: { _id: string; name: string } | null;
  term: Term | null;
  suggestedTerm?: SuggestedTerm | null;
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
  activeStudentCount?: number;
  classTeacher: { _id: string; firstName: string; lastName: string; role?: Role; isActive?: boolean } | null;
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
  strandsAdded?: number;
}

export interface SeedStrandsResult {
  learningArea: LearningArea;
  added: number;
  skipped: number;
}

export interface BulkCreateStreamsPayload {
  gradeIds?: string[];
  streamNames: string[];
  capacity: number;
}

export interface BulkCreateStreamsResult {
  created: number;
  skipped: number;
}

export interface RolloverYearPayload {
  sourceYearId: string;
  newYearName: string;
  terms: { name: TermName; startDate: string; endDate: string }[];
  setAsActive?: boolean;
  cloneTeacherAssignments?: boolean;
}

export interface RolloverYearResult {
  year: AcademicYear;
  clonedAssignmentsCount: number;
}

export interface YearPayload {
  name: string;
  terms: { name: TermName; startDate: string; endDate: string }[];
  setAsActive?: boolean;
}

// ---------------------------------------------------------------- Sprint 3: Staff & Students

export type CreatableStaffRole = 'DEPUTY_HEAD' | 'BURSAR' | 'CLASS_TEACHER' | 'SUBJECT_TEACHER';
export const CREATABLE_STAFF_ROLES: CreatableStaffRole[] = [
  'DEPUTY_HEAD',
  'BURSAR',
  'CLASS_TEACHER',
  'SUBJECT_TEACHER',
];
export const STAFF_ROLES: Role[] = [
  'SCHOOL_ADMIN',
  'DEPUTY_HEAD',
  'BURSAR',
  'CLASS_TEACHER',
  'SUBJECT_TEACHER',
];

export type Gender = 'MALE' | 'FEMALE';
export const GENDERS: Gender[] = ['MALE', 'FEMALE'];
export const GENDER_LABELS: Record<Gender, string> = {
  MALE: 'Male',
  FEMALE: 'Female',
};

export type BoardingStatus = 'DAY' | 'BOARDING';
export const BOARDING_STATUSES: BoardingStatus[] = ['DAY', 'BOARDING'];
export const BOARDING_LABELS: Record<BoardingStatus, string> = {
  DAY: 'Day',
  BOARDING: 'Boarding',
};

export type StudentStatus = 'ACTIVE' | 'TRANSFERRED' | 'GRADUATED' | 'SUSPENDED';
export const STUDENT_STATUSES: StudentStatus[] = ['ACTIVE', 'TRANSFERRED', 'GRADUATED', 'SUSPENDED'];
export const STUDENT_STATUS_LABELS: Record<StudentStatus, string> = {
  ACTIVE: 'Active',
  TRANSFERRED: 'Transferred',
  GRADUATED: 'Graduated',
  SUSPENDED: 'Suspended',
};

export type GuardianRelationship = 'FATHER' | 'MOTHER' | 'GUARDIAN';
export const GUARDIAN_RELATIONSHIPS: GuardianRelationship[] = ['FATHER', 'MOTHER', 'GUARDIAN'];
export const RELATIONSHIP_LABELS: Record<GuardianRelationship, string> = {
  FATHER: 'Father',
  MOTHER: 'Mother',
  GUARDIAN: 'Guardian',
};

export interface StaffMember {
  _id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  role: Role;
  isActive: boolean;
  lastLogin?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateStaffPayload {
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  role: CreatableStaffRole;
  password: string;
}

export interface UpdateStaffPayload {
  firstName?: string;
  lastName?: string;
  phone?: string | null;
  role?: CreatableStaffRole;
  isActive?: boolean;
  password?: string;
}

export interface TeacherAssignment {
  _id: string;
  academicYearId: string;
  teacherId: { _id: string; firstName: string; lastName: string; email: string; role: Role };
  gradeId: { _id: string; name: string; order: number; level: CurriculumLevel };
  streamId: { _id: string; name: string };
  learningAreaId: { _id: string; name: string; code: string; level: CurriculumLevel };
  createdAt: string;
}

export interface AssignmentsResponse {
  academicYear: { _id: string; name: string } | null;
  assignments: TeacherAssignment[];
}

export interface CreateAssignmentPayload {
  academicYearId?: string;
  teacherId: string;
  gradeId: string;
  streamId: string;
  learningAreaId: string;
}

export interface ParentOption {
  _id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  isActive: boolean;
  children: { _id: string; fullName: string; admissionNumber: string }[];
}

export interface StudentGuardian {
  parentUserId: {
    _id: string;
    firstName: string;
    lastName: string;
    email: string;
    phone?: string;
  } | null;
  relationship: GuardianRelationship;
  isPrimary: boolean;
}

export interface Student {
  _id: string;
  admissionNumber: string;
  upi?: string;
  birthCertificateNumber?: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  gender: Gender;
  dateOfBirth: string;
  photoUrl?: string;
  currentGradeId: { _id: string; name: string; order: number; level: CurriculumLevel } | null;
  currentStreamId: { _id: string; name: string } | null;
  admissionDate: string;
  boardingStatus: BoardingStatus;
  medicalNotes?: string;
  piiRestricted?: boolean;
  status: StudentStatus;
  guardians: StudentGuardian[];
  createdAt: string;
  updatedAt: string;
}

export interface StudentSibling {
  _id: string;
  admissionNumber: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  status: StudentStatus;
  currentGradeId: { _id: string; name: string } | null;
  currentStreamId: { _id: string; name: string } | null;
}

export interface PaginatedStudents {
  students: Student[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export type GuardianInput =
  | {
      mode: 'EXISTING';
      parentUserId: string;
      relationship: GuardianRelationship;
    }
  | {
      mode: 'NEW';
      firstName: string;
      lastName: string;
      email: string;
      phone: string;
      password?: string;
      relationship: GuardianRelationship;
    };

export interface AdmitStudentPayload {
  admissionNumber: string;
  upi?: string;
  birthCertificateNumber?: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  gender: Gender;
  dateOfBirth: string;
  currentGradeId: string;
  currentStreamId: string;
  admissionDate?: string;
  boardingStatus: BoardingStatus;
  medicalNotes?: string;
  guardian: GuardianInput;
}

export interface AdmitStudentResponse {
  student: Student;
  linkedExistingParent: boolean;
  temporaryPassword?: string;
}

export interface UpdateStudentPayload {
  admissionNumber?: string;
  upi?: string | null;
  birthCertificateNumber?: string | null;
  firstName?: string;
  middleName?: string | null;
  lastName?: string;
  gender?: Gender;
  dateOfBirth?: string;
  currentGradeId?: string;
  currentStreamId?: string;
  boardingStatus?: BoardingStatus;
  medicalNotes?: string | null;
  status?: StudentStatus;
}

export interface PhoneMatchCandidate {
  _id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
}

export interface PromoteStudentsPayload {
  action: 'PROMOTE' | 'GRADUATE';
  studentIds?: string[];
  sourceStreamId?: string;
  targetGradeId?: string;
  targetStreamId?: string;
  allowSkip?: boolean;
}

export interface PromoteStudentsResult {
  matchedCount: number;
  modifiedCount: number;
  action: 'PROMOTE' | 'GRADUATE';
}

// ---------------------------------------------------------------- Sprint 4: Finance

export const FINANCE_ADMIN_ROLES: Role[] = ['SCHOOL_ADMIN', 'BURSAR'];
export const FINANCE_ACCESS_ROLES: Role[] = ['SCHOOL_ADMIN', 'BURSAR', 'PARENT'];

export type FeeBoardingScope = 'DAY' | 'BOARDING' | 'ALL';
export const FEE_BOARDING_SCOPES: FeeBoardingScope[] = ['ALL', 'DAY', 'BOARDING'];
export const FEE_BOARDING_LABELS: Record<FeeBoardingScope, string> = {
  ALL: 'All (Day & Boarding)',
  DAY: 'Day only',
  BOARDING: 'Boarding only',
};

export type InvoiceCategory = 'TERM_FEE' | 'EXTRA_FEE';
export const INVOICE_CATEGORIES: InvoiceCategory[] = ['TERM_FEE', 'EXTRA_FEE'];
export const INVOICE_CATEGORY_LABELS: Record<InvoiceCategory, string> = {
  TERM_FEE: 'Term Fee',
  EXTRA_FEE: 'Extra Fee',
};

export type PaymentAccountType = 'MPESA_PAYBILL' | 'MPESA_TILL' | 'BANK' | 'OTHER';
export const PAYMENT_ACCOUNT_TYPES: PaymentAccountType[] = ['MPESA_PAYBILL', 'MPESA_TILL', 'BANK', 'OTHER'];
export const PAYMENT_ACCOUNT_TYPE_LABELS: Record<PaymentAccountType, string> = {
  MPESA_PAYBILL: 'M-Pesa Paybill',
  MPESA_TILL: 'M-Pesa Till',
  BANK: 'Bank Account',
  OTHER: 'Other',
};

export type ExtraFeeTargetType = 'SCHOOL' | 'LEVEL' | 'GRADE' | 'STREAM' | 'STUDENTS';
export const EXTRA_FEE_TARGETS: ExtraFeeTargetType[] = ['SCHOOL', 'LEVEL', 'GRADE', 'STREAM', 'STUDENTS'];
export const EXTRA_FEE_TARGET_LABELS: Record<ExtraFeeTargetType, string> = {
  SCHOOL: 'Whole School',
  LEVEL: 'CBE Level',
  GRADE: 'Specific Grades',
  STREAM: 'Specific Streams',
  STUDENTS: 'Specific Students',
};

export type InvoiceStatus = 'UNPAID' | 'PARTIAL' | 'PAID' | 'VOID';
export const INVOICE_STATUSES: InvoiceStatus[] = ['UNPAID', 'PARTIAL', 'PAID', 'VOID'];
export const INVOICE_STATUS_LABELS: Record<InvoiceStatus, string> = {
  UNPAID: 'Unpaid',
  PARTIAL: 'Partial',
  PAID: 'Paid',
  VOID: 'Void',
};

export type PaymentMethod = 'PAYSTACK' | 'MPESA_MANUAL' | 'BANK_TRANSFER' | 'CASH' | 'CHEQUE';
export type ManualPaymentMethod = 'MPESA_MANUAL' | 'BANK_TRANSFER' | 'CASH' | 'CHEQUE';
export const PAYMENT_METHODS: PaymentMethod[] = ['PAYSTACK', 'MPESA_MANUAL', 'BANK_TRANSFER', 'CASH', 'CHEQUE'];
export const MANUAL_PAYMENT_METHODS: ManualPaymentMethod[] = ['MPESA_MANUAL', 'BANK_TRANSFER', 'CASH', 'CHEQUE'];
export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  PAYSTACK: 'Paystack (Online)',
  MPESA_MANUAL: 'M-Pesa (Manual)',
  BANK_TRANSFER: 'Bank Transfer',
  CASH: 'Cash',
  CHEQUE: 'Cheque',
};

export type PaymentStatus = 'PENDING' | 'SUCCESS' | 'NEEDS_REVIEW' | 'FAILED' | 'REVERSED';
export const PAYMENT_STATUSES: PaymentStatus[] = ['PENDING', 'SUCCESS', 'NEEDS_REVIEW', 'FAILED', 'REVERSED'];
export const PAYMENT_STATUS_LABELS: Record<PaymentStatus, string> = {
  PENDING: 'Pending',
  SUCCESS: 'Success',
  NEEDS_REVIEW: 'Needs Review',
  FAILED: 'Failed',
  REVERSED: 'Reversed',
};

export interface FeeItem {
  name: string;
  amount: number;
  isOptional: boolean;
}

export interface FeeStructure {
  _id: string;
  academicYearId: { _id: string; name: string } | null;
  termName: TermName;
  level: CurriculumLevel;
  gradeId: { _id: string; name: string; order?: number } | null;
  boardingStatus: FeeBoardingScope;
  items: FeeItem[];
  totalMandatoryAmount: number;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceItem {
  name: string;
  amount: number;
}

export interface Invoice {
  _id: string;
  invoiceNumber: string;
  studentId: {
    _id: string;
    firstName: string;
    middleName?: string;
    lastName: string;
    admissionNumber: string;
    boardingStatus?: BoardingStatus;
    currentGradeId?: { _id: string; name: string; level?: CurriculumLevel } | null;
    currentStreamId?: { _id: string; name: string } | null;
    primaryGuardian?: { firstName: string; lastName: string; phone?: string } | null;
  } | null;
  academicYearId: { _id: string; name: string } | null;
  termName: TermName;
  category?: InvoiceCategory;
  title?: string;
  description?: string;
  isOptional?: boolean;
  items: InvoiceItem[];
  totalAmount: number;
  amountPaid: number;
  balance: number;
  status: InvoiceStatus;
  dueDate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface InvoiceSummary {
  totalBilled: number;
  totalCollected: number;
  totalBalance: number;
  collectionRate: number;
  optionalBilled?: number;
  optionalCollected?: number;
  optionalBalance?: number;
}

export interface PaginatedInvoices {
  invoices: Invoice[];
  summary: InvoiceSummary;
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface Payment {
  _id: string;
  receiptNumber: string;
  invoiceId: {
    _id: string;
    invoiceNumber: string;
    termName: TermName;
    category?: InvoiceCategory;
    title?: string;
    isOptional?: boolean;
    totalAmount: number;
    amountPaid: number;
    balance: number;
    status: InvoiceStatus;
  } | null;
  studentId: {
    _id: string;
    firstName: string;
    middleName?: string;
    lastName: string;
    admissionNumber: string;
  } | null;
  amount: number;
  method: PaymentMethod;
  reference: string;
  status: PaymentStatus;
  paidAt?: string;
  recordedBy?: { _id: string; firstName: string; lastName: string; role: Role } | null;
  notes?: string;
  reviewReason?: string;
  excessAmount?: number;
  reversedAt?: string;
  reversedBy?: { _id: string; firstName: string; lastName: string; role: Role } | null;
  reversalReason?: string;
  resolvedAt?: string;
  resolvedBy?: { _id: string; firstName: string; lastName: string; role: Role } | null;
  resolutionNote?: string;
  paystackData?: Record<string, unknown>;
  createdAt: string;
}

export interface PaginatedPayments {
  payments: Payment[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface CreateFeeStructurePayload {
  academicYearId?: string;
  termName: TermName;
  level: CurriculumLevel;
  gradeId?: string | null;
  boardingStatus: FeeBoardingScope;
  items: FeeItem[];
}

export interface UpdateFeeStructurePayload {
  gradeId?: string | null;
  boardingStatus?: FeeBoardingScope;
  items?: FeeItem[];
}

export interface GenerateInvoicesPayload {
  academicYearId?: string;
  termName: TermName;
  level?: CurriculumLevel;
  gradeId?: string;
  studentId?: string;
  includeOptionalItems?: boolean;
  dueDate?: string;
}

export interface CloneFeeStructuresPayload {
  sourceAcademicYearId: string;
  sourceTermName: TermName;
  targetAcademicYearId: string;
  targetTermName: TermName;
}

export interface CloneFeeStructuresResult {
  created: number;
  skipped: number;
}

export interface LearnerStatementEntry {
  id: string;
  date: string;
  type: 'DEBIT' | 'CREDIT';
  reference: string;
  description: string;
  termLabel: string;
  category: 'TERM_FEE' | 'EXTRA_FEE' | 'PAYMENT';
  isOptional: boolean;
  debit: number;
  credit: number;
  method?: PaymentMethod;
  runningBalance: number;
}

export interface LearnerStatementResponse {
  school: {
    _id: string;
    name: string;
    code: string;
    address?: string;
    phone?: string;
    email?: string;
  } | null;
  student: {
    _id: string;
    firstName: string;
    middleName?: string;
    lastName: string;
    admissionNumber: string;
    upi?: string;
    boardingStatus?: BoardingStatus;
    currentGradeId?: { _id: string; name: string; level?: CurriculumLevel } | null;
    currentStreamId?: { _id: string; name: string } | null;
  } | null;
  entries: LearnerStatementEntry[];
  summary: {
    totalBilled: number;
    totalPaid: number;
    netBalance: number;
    optionalBilled: number;
    optionalPaid: number;
    optionalBalance: number;
  };
  generatedAt: string;
}

export interface ParentPortalChild {
  _id: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  admissionNumber: string;
  currentGradeId?: { _id: string; name: string; level?: CurriculumLevel } | null;
  currentStreamId?: { _id: string; name: string } | null;
}

export interface ParentPortalResponse {
  children: ParentPortalChild[];
  invoices: Invoice[];
  payments: Payment[];
  settings: FinanceSettings;
}

export interface GenerateInvoicesResult {
  created: number;
  skipped: number;
  missingFeeStructure: number;
}

export interface ManualPaymentPayload {
  invoiceId: string;
  amount: number;
  method: ManualPaymentMethod;
  reference: string;
  paidAt?: string;
  notes?: string;
}

export interface PaystackInitResponse {
  authorizationUrl: string;
  reference: string;
  receiptNumber: string;
  paymentId: string;
}

export interface PaystackVerifyResponse {
  payment: Payment;
  invoice: Invoice | null;
  alreadySettled: boolean;
}

export interface PaymentAccount {
  _id?: string;
  type: PaymentAccountType;
  label: string;
  bankOrProvider: string;
  accountNumber: string;
  accountName?: string;
  branch?: string;
  referenceFormat?: string;
  isActive: boolean;
}

export interface ConfirmationContact {
  officeName: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  officeHours?: string;
  instructions: string;
}

export interface FinanceSettings {
  _id?: string;
  schoolId?: string;
  onlinePaymentsEnabled: boolean;
  paymentAccounts: PaymentAccount[];
  confirmationContact: ConfirmationContact;
  createdAt?: string;
  updatedAt?: string;
}

export interface CreateExtraFeePayload {
  title: string;
  description?: string;
  amount: number;
  dueDate?: string;
  isOptional: boolean;
  allowDuplicate?: boolean;
  academicYearId?: string;
  termName: TermName;
  targetType: ExtraFeeTargetType;
  targetLevel?: CurriculumLevel;
  targetGradeIds?: string[];
  targetStreamIds?: string[];
  targetStudentIds?: string[];
}

export interface CreateExtraFeeResult {
  created: number;
  skipped?: number;
  title: string;
  totalExpected: number;
}

// ---------------------------------------------------------------- Sprint 5: CBE Assessments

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

export type CbeRubric = 'EE' | 'ME' | 'AE' | 'BE';
export const CBE_RUBRICS: CbeRubric[] = ['EE', 'ME', 'AE', 'BE'];
export const RUBRIC_POINTS: Record<CbeRubric, number> = {
  EE: 4,
  ME: 3,
  AE: 2,
  BE: 1,
};
export const RUBRIC_LABELS: Record<CbeRubric, string> = {
  EE: 'Exceeding Expectations',
  ME: 'Meeting Expectations',
  AE: 'Approaching Expectations',
  BE: 'Below Expectations',
};

export type AssessmentType = 'FORMATIVE' | 'SUMMATIVE' | 'SBA' | 'PRACTICAL' | 'CSL';
export const ASSESSMENT_TYPES: AssessmentType[] = ['FORMATIVE', 'SUMMATIVE', 'SBA', 'PRACTICAL', 'CSL'];
export const ASSESSMENT_TYPE_LABELS: Record<AssessmentType, string> = {
  FORMATIVE: 'Formative',
  SUMMATIVE: 'Summative',
  SBA: 'School-Based Assessment (SBA)',
  PRACTICAL: 'Practical',
  CSL: 'Community Service Learning (CSL)',
};

export interface AssessmentRecord {
  _id: string;
  academicYearId: string;
  termName: TermName;
  gradeId: string;
  streamId: string;
  studentId: string;
  learningAreaId: string;
  assessmentType: AssessmentType;
  strandName: string;
  subStrandName?: string;
  rubric: CbeRubric;
  points: number;
  scorePercentage?: number;
  teacherRemark?: string;
  assessedBy: string;
  updatedAt: string;
}

export interface AssessmentGridRow {
  student: {
    _id: string;
    admissionNumber: string;
    upi?: string;
    firstName: string;
    middleName?: string;
    lastName: string;
    gender: Gender;
    status?: StudentStatus;
  };
  assessment: AssessmentRecord | null;
  isPublished?: boolean;
}

export interface AssessmentGridResponse {
  meta: {
    academicYear: { _id: string; name: string };
    termName: TermName;
    grade: { _id: string; name: string; level: CurriculumLevel };
    stream: { _id: string; name: string };
    learningArea: LearningArea;
    assessmentType: AssessmentType;
    strandName: string;
  };
  rows: AssessmentGridRow[];
}

export interface BulkUpsertAssessmentsPayload {
  academicYearId: string;
  termName: TermName;
  streamId: string;
  learningAreaId: string;
  assessmentType: AssessmentType;
  strandName?: string;
  subStrandName?: string;
  entries: {
    studentId: string;
    rubric: CbeRubric;
    scorePercentage?: number | null;
    teacherRemark?: string | null;
  }[];
}

export interface TermReport {
  _id: string;
  academicYearId: string | { _id: string; name: string };
  termName: TermName;
  studentId: string;
  gradeId?: string | { _id: string; name: string; level?: CurriculumLevel } | null;
  streamId?: string | { _id: string; name: string } | null;
  classTeacherRemark?: string;
  headTeacherRemark?: string;
  nextTermOpensOn?: string;
  isPublished: boolean;
  updatedAt: string;
}

export interface StaffReportCardRow {
  student: {
    _id: string;
    admissionNumber: string;
    upi?: string;
    firstName: string;
    middleName?: string;
    lastName: string;
    currentGradeId: { _id: string; name: string; level: CurriculumLevel } | null;
    currentStreamId: { _id: string; name: string } | null;
  };
  termReport: TermReport | null;
  assessedLearningAreas: number;
}

export interface StaffReportCardsResponse {
  academicYear: { _id: string; name: string };
  termName: TermName;
  rows: StaffReportCardRow[];
}

export interface ParentPublishedReport {
  _id: string;
  academicYearId: { _id: string; name: string } | null;
  termName: TermName;
  gradeId?: string | { _id: string; name: string; level?: CurriculumLevel } | null;
  streamId?: string | { _id: string; name: string } | null;
  studentId: {
    _id: string;
    firstName: string;
    middleName?: string;
    lastName: string;
    admissionNumber: string;
    upi?: string;
    currentGradeId: { _id: string; name: string; level: CurriculumLevel } | null;
    currentStreamId: { _id: string; name: string } | null;
  } | null;
  isPublished: boolean;
  updatedAt: string;
}

export interface ParentReportCardsResponse {
  children: {
    _id: string;
    firstName: string;
    middleName?: string;
    lastName: string;
    admissionNumber: string;
    upi?: string;
    currentGradeId: { _id: string; name: string; level: CurriculumLevel } | null;
    currentStreamId: { _id: string; name: string } | null;
  }[];
  publishedReports: ParentPublishedReport[];
}

export interface ReportCardEntry {
  _id: string;
  assessmentType: AssessmentType;
  strandName: string;
  subStrandName?: string;
  rubric: CbeRubric;
  rubricLabel: string;
  points: number;
  scorePercentage: number | null;
  teacherRemark: string;
}

export interface ReportCardLearningArea {
  learningArea: { _id: string; name: string; code: string; level: CurriculumLevel; isCore: boolean };
  averagePoints: number;
  overallRubric: CbeRubric;
  overallRubricLabel: string;
  averageScorePercentage: number | null;
  teacherRemarks: string;
  entries: ReportCardEntry[];
}

export interface ReportAttendanceSummary {
  present: number;
  absent: number;
  late: number;
  excused: number;
  totalDays: number;
  attendanceRate: number | null;
}

export interface ReportCardResponse {
  school: {
    name: string;
    code: string;
    email?: string;
    phone?: string;
    address?: string;
    logoUrl?: string;
  };
  academicYear: { _id: string; name: string };
  termName: TermName;
  student: {
    _id: string;
    admissionNumber: string;
    upi?: string;
    firstName: string;
    middleName?: string;
    lastName: string;
    gender: Gender;
    dateOfBirth?: string;
    photoUrl?: string;
    currentGradeId: { _id: string; name: string; level: CurriculumLevel } | null;
    currentStreamId: {
      _id: string;
      name: string;
      classTeacherId?: { _id: string; firstName: string; lastName: string } | null;
    } | null;
  };
  termReport: TermReport | null;
  learningAreas: ReportCardLearningArea[];
  summary: {
    assessedLearningAreas: number;
    overallAveragePoints: number | null;
    overallRubric: CbeRubric | null;
    overallRubricLabel: string | null;
  };
  attendanceSummary?: ReportAttendanceSummary;
}

export interface StreamReadinessLearningArea {
  learningAreaId: string;
  name: string;
  code: string;
  isCore: boolean;
  assignedTeacherName?: string;
  assessedCount: number;
  completionPercent: number;
}

export interface StreamReadinessResponse {
  academicYear: { _id: string; name: string };
  termName: TermName;
  grade: { _id: string; name: string; level: CurriculumLevel };
  stream: { _id: string; name: string };
  totalStudents: number;
  missingUpiCount: number;
  classRemarksCount: number;
  headRemarksCount: number;
  publishedCount: number;
  learningAreas: StreamReadinessLearningArea[];
}

export type AutoRemarksTarget = 'CLASS_TEACHER' | 'HEAD_TEACHER';

export interface AutoRemarksPayload {
  academicYearId: string;
  termName: TermName;
  streamId: string;
  target: AutoRemarksTarget;
}

export interface AutoRemarksResult {
  updated: number;
  skipped: number;
  target: AutoRemarksTarget;
}

export interface StreamPrintResponse {
  school: ReportCardResponse['school'];
  academicYear: { _id: string; name: string };
  termName: TermName;
  grade: { _id: string; name: string; level: CurriculumLevel };
  stream: { _id: string; name: string };
  reports: ReportCardResponse[];
}

export interface PortfolioItem {
  _id: string;
  studentId: {
    _id: string;
    firstName: string;
    middleName?: string;
    lastName: string;
    admissionNumber: string;
    currentGradeId?: { _id: string; name: string } | null;
    currentStreamId?: { _id: string; name: string } | null;
  } | null;
  academicYearId: { _id: string; name: string } | null;
  termName: TermName;
  learningAreaId: { _id: string; name: string; code: string; level: CurriculumLevel } | null;
  strandName?: string;
  title: string;
  description?: string;
  evidenceUrl?: string;
  rubric?: CbeRubric;
  uploadedBy?: { _id: string; firstName: string; lastName: string; role: Role } | null;
  createdAt: string;
}

export interface PaginatedPortfolios {
  items: PortfolioItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface CreatePortfolioPayload {
  studentId: string;
  academicYearId?: string;
  termName: TermName;
  learningAreaId: string;
  strandName?: string;
  title: string;
  description?: string;
  evidenceUrl?: string;
  rubric?: CbeRubric;
}

// ---------------------------------------------------------------- Sprint 6: Attendance, Announcements & Overview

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
export const SCHOOL_ALL_ROLES: Role[] = [
  'SCHOOL_ADMIN',
  'DEPUTY_HEAD',
  'BURSAR',
  'CLASS_TEACHER',
  'SUBJECT_TEACHER',
  'PARENT',
];

export type AttendanceSession = 'DAILY' | 'LESSON';
export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'EXCUSED';
export const ATTENDANCE_STATUSES: AttendanceStatus[] = ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'];
export const ATTENDANCE_STATUS_LABELS: Record<AttendanceStatus, string> = {
  PRESENT: 'Present',
  ABSENT: 'Absent',
  LATE: 'Late',
  EXCUSED: 'Excused',
};

export interface AttendanceRecord {
  _id: string;
  date: string;
  session: AttendanceSession;
  status: AttendanceStatus;
  remark?: string;
  learningAreaId?: string | { _id: string; name: string; code: string } | null;
  studentId?: string | { _id: string; firstName: string; lastName: string; admissionNumber: string };
}

export interface AttendanceSheetResponse {
  meta: {
    academicYear: { _id: string; name: string };
    termName: TermName;
    grade: { _id: string; name: string; level: CurriculumLevel };
    stream: { _id: string; name: string };
    date: string;
    session: AttendanceSession;
    learningArea: { _id: string; name: string; code: string } | null;
  };
  rows: {
    student: {
      _id: string;
      admissionNumber: string;
      upi?: string;
      firstName: string;
      middleName?: string;
      lastName: string;
      gender: Gender;
    };
    attendance: AttendanceRecord | null;
  }[];
}

export interface BulkUpsertAttendancePayload {
  academicYearId?: string;
  termName?: TermName;
  streamId: string;
  date: string;
  session: AttendanceSession;
  learningAreaId?: string | null;
  records: {
    studentId: string;
    status: AttendanceStatus;
    remark?: string | null;
  }[];
}

export interface AttendanceCounts {
  total: number;
  present: number;
  absent: number;
  late: number;
  excused: number;
  rate: number;
}

export interface ParentAttendanceSummaryResponse {
  children: {
    _id: string;
    firstName: string;
    middleName?: string;
    lastName: string;
    admissionNumber: string;
    currentGradeId: { _id: string; name: string } | null;
    currentStreamId: { _id: string; name: string } | null;
  }[];
  from?: string;
  to?: string;
  summary: AttendanceCounts;
  records: AttendanceRecord[];
}

export interface StaffAttendanceSummaryResponse {
  from: string;
  to: string;
  session: AttendanceSession;
  summary: AttendanceCounts;
  breakdown: (AttendanceCounts & { date: string })[];
}

export type AnnouncementAudience = 'ALL' | 'STAFF' | 'PARENTS';
export const ANNOUNCEMENT_AUDIENCES: AnnouncementAudience[] = ['ALL', 'STAFF', 'PARENTS'];
export const ANNOUNCEMENT_AUDIENCE_LABELS: Record<AnnouncementAudience, string> = {
  ALL: 'Everyone',
  STAFF: 'Staff Only',
  PARENTS: 'Parents Only',
};

export type AnnouncementTargetLevel = 'ALL' | CurriculumLevel;
export const ANNOUNCEMENT_TARGET_LEVELS: AnnouncementTargetLevel[] = [
  'ALL',
  'PRE_PRIMARY',
  'LOWER_PRIMARY',
  'UPPER_PRIMARY',
  'JUNIOR_SCHOOL',
];
export const ANNOUNCEMENT_LEVEL_LABELS: Record<AnnouncementTargetLevel, string> = {
  ALL: 'All Levels',
  PRE_PRIMARY: 'Pre-Primary',
  LOWER_PRIMARY: 'Lower Primary',
  UPPER_PRIMARY: 'Upper Primary',
  JUNIOR_SCHOOL: 'Junior School',
};

export interface Announcement {
  _id: string;
  title: string;
  body: string;
  audience: AnnouncementAudience;
  targetLevel: AnnouncementTargetLevel;
  isPinned: boolean;
  createdBy: { _id: string; firstName: string; lastName: string; role: Role } | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateAnnouncementPayload {
  title: string;
  body: string;
  audience: AnnouncementAudience;
  targetLevel: AnnouncementTargetLevel;
  isPinned: boolean;
}

interface OverviewTermContext {
  academicYearName: string;
  termName: TermName | null;
}

interface OverviewFinance {
  totalBilled: number;
  totalCollected: number;
  totalBalance: number;
  collectionRate: number;
  optionalBilled?: number;
  optionalCollected?: number;
  optionalBalance?: number;
  unpaidCount: number;
  partialCount: number;
  paidCount: number;
  hasActiveTerm: boolean;
}

export type DashboardOverview =
  | {
      role: 'SUPER_ADMIN';
      stats: {
        totalSchools: number;
        activeSchools: number;
        trialSchools: number;
        suspendedSchools: number;
      };
      recentSchools: Pick<
        School,
        '_id' | 'name' | 'code' | 'slug' | 'levelsOffered' | 'subscriptionStatus' | 'isActive' | 'createdAt'
      >[];
    }
  | {
      role: 'SCHOOL_ADMIN' | 'DEPUTY_HEAD';
      termContext: OverviewTermContext | null;
      today: string;
      stats: {
        activeStudents: number;
        activeStaff: number;
        todayAttendanceRate: number | null;
        todayMarkedCount: number;
        todayPresentCount: number;
      };
      studentsByLevel: { level: CurriculumLevel; count: number }[];
      finance: OverviewFinance;
      announcements: Announcement[];
    }
  | {
      role: 'BURSAR';
      termContext: OverviewTermContext | null;
      finance: OverviewFinance;
      recentPayments: {
        _id: string;
        receiptNumber: string;
        amount: number;
        method: PaymentMethod;
        paidAt?: string;
        createdAt: string;
        studentId: { _id: string; firstName: string; lastName: string; admissionNumber: string } | null;
        invoiceId: { _id: string; invoiceNumber: string; termName: TermName } | null;
      }[];
      announcements: Announcement[];
    }
  | {
      role: 'CLASS_TEACHER' | 'SUBJECT_TEACHER';
      termContext: OverviewTermContext | null;
      today: string;
      stats: {
        classStreamCount: number;
        assignedSubjectsCount: number;
        assignedStreamCount: number;
        rollCallsCompleted: number;
      };
      rollCallStreams: {
        streamId: string;
        label: string;
        studentCount: number;
        markedCount: number;
        completed: boolean;
      }[];
      assignments: {
        _id: string;
        gradeId: { _id: string; name: string } | null;
        streamId: { _id: string; name: string } | null;
        learningAreaId: { _id: string; name: string; code: string } | null;
      }[];
      announcements: Announcement[];
    }
  | {
      role: 'PARENT';
      termContext: OverviewTermContext | null;
      children: {
        _id: string;
        firstName: string;
        middleName?: string;
        lastName: string;
        admissionNumber: string;
        currentGradeId: { _id: string; name: string; level: CurriculumLevel } | null;
        currentStreamId: { _id: string; name: string } | null;
        feeBalance: number;
        feeBilled: number;
        optionalFeeBalance?: number;
        hasActiveTerm?: boolean;
        attendance: {
          present: number;
          absent: number;
          late: number;
          excused: number;
          total: number;
          rate: number | null;
        };
      }[];
      announcements: Announcement[];
    };
