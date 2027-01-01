import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import { useAcademicStore } from '@/store/academicStore';
import { useAuthStore } from '@/store/authStore';
import type {
  AcademicYear,
  AdmitStudentPayload,
  AdmitStudentResponse,
  Announcement,
  ApiEnvelope,
  AssessmentGridResponse,
  AssessmentType,
  AssignmentsResponse,
  AttendanceSession,
  AttendanceSheetResponse,
  AuthUser,
  AutoRemarksPayload,
  AutoRemarksResult,
  BoardingStatus,
  BulkCreateStreamsPayload,
  BulkCreateStreamsResult,
  BulkUpsertAssessmentsPayload,
  BulkUpsertAttendancePayload,
  CloneFeeStructuresPayload,
  CloneFeeStructuresResult,
  CreateAnnouncementPayload,
  CreateAssignmentPayload,
  CreateExtraFeePayload,
  CreateExtraFeeResult,
  CreateFeeStructurePayload,
  CreatePortfolioPayload,
  CreateStaffPayload,
  CurrentAcademicContext,
  CurriculumLevel,
  DashboardOverview,
  FeeStructure,
  FinanceSettings,
  Gender,
  GenerateInvoicesPayload,
  GenerateInvoicesResult,
  Grade,
  Invoice,
  InvoiceCategory,
  InvoiceStatus,
  LearnerStatementResponse,
  LearningArea,
  LoginResponse,
  ManualPaymentPayload,
  OnboardSchoolPayload,
  PaginatedInvoices,
  PaginatedPayments,
  PaginatedPortfolios,
  PaginatedStudents,
  ParentAttendanceSummaryResponse,
  ParentOption,
  ParentPortalResponse,
  ParentReportCardsResponse,
  Payment,
  PaymentMethod,
  PaymentStatus,
  PaystackInitResponse,
  PaystackVerifyResponse,
  PortfolioItem,
  PromoteStudentsPayload,
  PromoteStudentsResult,
  ReportCardResponse,
  ResetSchoolAdminPasswordResult,
  Role,
  RolloverYearPayload,
  RolloverYearResult,
  School,
  SchoolSummary,
  SeedCbeResult,
  SeedStrandsResult,
  StaffAttendanceSummaryResponse,
  StaffMember,
  StaffReportCardsResponse,
  Stream,
  StreamPrintResponse,
  StreamReadinessResponse,
  Student,
  StudentSibling,
  StudentStatus,
  TeacherAssignment,
  TeacherOption,
  TermName,
  TermReport,
  UpdateFeeStructurePayload,
  UpdateSchoolPayload,
  UpdateSchoolStatusPayload,
  UpdateStaffPayload,
  UpdateStudentPayload,
  YearPayload,
} from '@/types';

const baseURL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:5000/api/v1';

export const api = axios.create({
  baseURL,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
  timeout: 20_000,
});

// Attach JWT to every request.
api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) config.headers.set('Authorization', `Bearer ${token}`);
  return config;
});

type RetryableRequestConfig = InternalAxiosRequestConfig & { _retry?: boolean };

export const SUSPENSION_REASON_STORAGE_KEY = 'msingipoaos_suspension_reason';

type SuspensionErrorBody = {
  code?: string;
  suspensionReason?: string | null;
};

let refreshPromise: Promise<LoginResponse> | null = null;

function redirectToLogin(search: string) {
  if (typeof window !== 'undefined' && window.location.pathname !== '/login') {
    window.location.assign(`/login${search}`);
  }
}

function redirectToExpiredLogin() {
  useAcademicStore.getState().reset();
  useAuthStore.getState().logout();
  redirectToLogin('?expired=1');
}

function handleSchoolSuspended(reason?: string | null) {
  useAcademicStore.getState().reset();
  useAuthStore.getState().logout();
  if (typeof window !== 'undefined') {
    try {
      if (reason) window.sessionStorage.setItem(SUSPENSION_REASON_STORAGE_KEY, reason);
      else window.sessionStorage.removeItem(SUSPENSION_REASON_STORAGE_KEY);
    } catch {
      // Ignore storage access errors in restricted browsing modes.
    }
  }
  void axios.post(`${baseURL}/auth/logout`, {}, { withCredentials: true, timeout: 5_000 }).catch(() => undefined);
  redirectToLogin('?suspended=1');
}

// Single-flight refresh interceptor: on 401, attempt one /auth/refresh using the HTTP-only cookie.
api.interceptors.response.use(
  (res) => res,
  async (error: AxiosError) => {
    const originalConfig = error.config as RetryableRequestConfig | undefined;
    const url = originalConfig?.url ?? '';
    const status = error.response?.status;
    const errData = error.response?.data as SuspensionErrorBody | undefined;

    if (
      !url.includes('/auth/login') &&
      !url.includes('/auth/logout') &&
      (status === 401 || status === 403) &&
      errData?.code === 'SCHOOL_SUSPENDED'
    ) {
      handleSchoolSuspended(errData.suspensionReason);
      return Promise.reject(error);
    }

    const isSkipRefreshCall =
      url.includes('/auth/login') ||
      url.includes('/auth/refresh') ||
      url.includes('/auth/logout') ||
      url.includes('/auth/change-password');

    if (status !== 401 || !originalConfig || isSkipRefreshCall) {
      return Promise.reject(error);
    }

    if (originalConfig._retry) {
      redirectToExpiredLogin();
      return Promise.reject(error);
    }

    originalConfig._retry = true;
    try {
      if (!refreshPromise) {
        refreshPromise = axios
          .post<ApiEnvelope<LoginResponse>>(`${baseURL}/auth/refresh`, {}, { withCredentials: true, timeout: 20_000 })
          .then((res) => res.data.data)
          .finally(() => {
            refreshPromise = null;
          });
      }
      const refreshed = await refreshPromise;
      useAuthStore.getState().setAuth(refreshed);
      originalConfig.headers.set('Authorization', `Bearer ${refreshed.token}`);
      return api(originalConfig);
    } catch (refreshErr) {
      if (axios.isAxiosError(refreshErr)) {
        const refreshData = refreshErr.response?.data as SuspensionErrorBody | undefined;
        if (refreshData?.code === 'SCHOOL_SUSPENDED') {
          handleSchoolSuspended(refreshData.suspensionReason);
          return Promise.reject(error);
        }
      }
      redirectToExpiredLogin();
      return Promise.reject(error);
    }
  },
);

export function getErrorMessage(err: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as
      | { message?: string; details?: { path?: string; message: string }[] }
      | undefined;
    if (Array.isArray(data?.details) && data.details.length > 0 && data.details[0]?.message) {
      return data.details.map((d) => d.message).join('. ');
    }
    if (data?.message) return data.message;
    if (err.code === 'ERR_NETWORK') return 'Cannot reach the server. Check your connection.';
    if (err.code === 'ECONNABORTED') return 'The request timed out. Please try again.';
  }
  if (err instanceof Error && err.message) return err.message;
  return fallback;
}

// ---- Typed endpoints -------------------------------------------------------

export const authApi = {
  login: async (email: string, password: string) => {
    const { data } = await api.post<ApiEnvelope<LoginResponse>>('/auth/login', { email, password });
    return data.data;
  },
  refresh: async () => {
    const { data } = await api.post<ApiEnvelope<LoginResponse>>('/auth/refresh');
    return data.data;
  },
  logout: async () => {
    await api.post('/auth/logout');
  },
  changePassword: async (payload: { currentPassword: string; newPassword: string }) => {
    const { data } = await api.post<ApiEnvelope<LoginResponse> & { message: string }>(
      '/auth/change-password',
      payload,
    );
    return data;
  },
  me: async () => {
    const { data } = await api.get<ApiEnvelope<{ user: AuthUser; school: SchoolSummary | null }>>('/auth/me');
    return data.data;
  },
};

export const schoolsApi = {
  list: async () => {
    const { data } = await api.get<ApiEnvelope<{ schools: School[] }>>('/schools');
    return data.data.schools;
  },
  create: async (payload: OnboardSchoolPayload) => {
    const { data } = await api.post<ApiEnvelope<{ school: School }>>('/schools', payload);
    return data.data.school;
  },
  update: async (id: string, payload: UpdateSchoolPayload) => {
    const { data } = await api.patch<ApiEnvelope<{ school: School }> & { message: string }>(
      `/schools/${id}`,
      payload,
    );
    return data.data.school;
  },
  updateStatus: async (id: string, payload: UpdateSchoolStatusPayload) => {
    const { data } = await api.patch<ApiEnvelope<{ school: School }> & { message: string }>(
      `/schools/${id}/status`,
      payload,
    );
    return data.data.school;
  },
  resetAdminPassword: async (id: string, userId: string, payload?: { password?: string }) => {
    const { data } = await api.post<ApiEnvelope<ResetSchoolAdminPasswordResult> & { message: string }>(
      `/schools/${id}/admins/${userId}/reset-password`,
      payload ?? {},
    );
    return data.data;
  },
};

// ---- Academics (Sprint 2). The server derives schoolId from the JWT; we never send it.

type StreamInput = { gradeId?: string; name?: string; capacity?: number; classTeacherId?: string | null };
type StrandInput = { name: string; subStrands: string[] };
type LearningAreaInput = { name: string; code: string; level: CurriculumLevel; isCore: boolean };

export const academicsApi = {
  current: async () => (await api.get<ApiEnvelope<CurrentAcademicContext>>('/academics/current')).data.data,

  // years
  listYears: async () => (await api.get<ApiEnvelope<{ years: AcademicYear[] }>>('/academics/years')).data.data.years,
  createYear: async (payload: YearPayload) =>
    (await api.post<ApiEnvelope<{ year: AcademicYear }>>('/academics/years', payload)).data.data.year,
  updateYear: async (id: string, payload: Partial<YearPayload> & { status?: 'ACTIVE' | 'ARCHIVED' }) =>
    (await api.patch<ApiEnvelope<{ year: AcademicYear }>>(`/academics/years/${id}`, payload)).data.data.year,
  deleteYear: async (id: string) => void (await api.delete(`/academics/years/${id}`)),
  activateYear: async (id: string, termName?: TermName) =>
    (await api.post<ApiEnvelope<{ year: AcademicYear }>>(`/academics/years/${id}/activate`, { termName })).data.data.year,
  rolloverYear: async (payload: RolloverYearPayload) =>
    (await api.post<ApiEnvelope<RolloverYearResult> & { message: string }>('/academics/years/rollover', payload)).data,

  // grades & streams
  seedCbe: async (payload?: { includeStarterStrands?: boolean }) =>
    (
      await api.post<ApiEnvelope<SeedCbeResult> & { message: string }>(
        '/academics/seed-cbe',
        payload ?? { includeStarterStrands: true },
      )
    ).data,
  listGrades: async () => (await api.get<ApiEnvelope<{ grades: Grade[] }>>('/academics/grades')).data.data.grades,
  createGrade: async (name: string) =>
    (await api.post<ApiEnvelope<{ grade: Grade }>>('/academics/grades', { name })).data.data.grade,
  listStreams: async () => (await api.get<ApiEnvelope<{ streams: Stream[] }>>('/academics/streams')).data.data.streams,
  listTeachers: async () =>
    (await api.get<ApiEnvelope<{ teachers: TeacherOption[] }>>('/academics/teachers')).data.data.teachers,
  createStream: async (payload: StreamInput) =>
    (await api.post<ApiEnvelope<{ stream: Stream }>>('/academics/streams', payload)).data.data.stream,
  bulkCreateStreams: async (payload: BulkCreateStreamsPayload) =>
    (await api.post<ApiEnvelope<BulkCreateStreamsResult> & { message: string }>('/academics/streams/bulk', payload))
      .data,
  updateStream: async (id: string, payload: StreamInput) =>
    (await api.patch<ApiEnvelope<{ stream: Stream }>>(`/academics/streams/${id}`, payload)).data.data.stream,
  deleteStream: async (id: string) => void (await api.delete(`/academics/streams/${id}`)),

  // learning areas, strands, sub-strands
  listLearningAreas: async (params?: { level?: CurriculumLevel; includeStrands?: boolean }) =>
    (await api.get<ApiEnvelope<{ learningAreas: LearningArea[] }>>('/academics/learning-areas', { params })).data.data
      .learningAreas,
  createLearningArea: async (payload: LearningAreaInput) =>
    (await api.post<ApiEnvelope<{ learningArea: LearningArea }>>('/academics/learning-areas', payload)).data.data
      .learningArea,
  updateLearningArea: async (id: string, payload: Partial<Omit<LearningAreaInput, 'level'>>) =>
    (await api.patch<ApiEnvelope<{ learningArea: LearningArea }>>(`/academics/learning-areas/${id}`, payload)).data
      .data.learningArea,
  deleteLearningArea: async (id: string) => void (await api.delete(`/academics/learning-areas/${id}`)),
  seedLearningAreaStrands: async (laId: string) =>
    (await api.post<ApiEnvelope<SeedStrandsResult> & { message: string }>(`/academics/learning-areas/${laId}/seed-strands`))
      .data,
  addStrand: async (laId: string, payload: StrandInput) =>
    (await api.post<ApiEnvelope<{ learningArea: LearningArea }>>(`/academics/learning-areas/${laId}/strands`, payload))
      .data.data.learningArea,
  updateStrand: async (laId: string, strandId: string, payload: StrandInput) =>
    (await api.patch<ApiEnvelope<{ learningArea: LearningArea }>>(
      `/academics/learning-areas/${laId}/strands/${strandId}`,
      payload,
    )).data.data.learningArea,
  deleteStrand: async (laId: string, strandId: string) =>
    (await api.delete<ApiEnvelope<{ learningArea: LearningArea }>>(`/academics/learning-areas/${laId}/strands/${strandId}`))
      .data.data.learningArea,
};

// ---- Staff & Teacher Assignments (Sprint 3)

export const staffApi = {
  list: async (params?: { role?: Role; search?: string; isActive?: boolean }) =>
    (await api.get<ApiEnvelope<{ staff: StaffMember[] }>>('/staff', { params })).data.data.staff,
  create: async (payload: CreateStaffPayload) =>
    (await api.post<ApiEnvelope<{ staff: StaffMember }>>('/staff', payload)).data.data.staff,
  update: async (id: string, payload: UpdateStaffPayload) =>
    (await api.patch<ApiEnvelope<{ staff: StaffMember }>>(`/staff/${id}`, payload)).data.data.staff,

  listAssignments: async (params?: {
    academicYearId?: string;
    gradeId?: string;
    streamId?: string;
    teacherId?: string;
  }) => (await api.get<ApiEnvelope<AssignmentsResponse>>('/staff/assignments', { params })).data.data,
  createAssignment: async (payload: CreateAssignmentPayload) =>
    (await api.post<ApiEnvelope<{ assignment: TeacherAssignment }>>('/staff/assignments', payload)).data.data
      .assignment,
  deleteAssignment: async (id: string) => void (await api.delete(`/staff/assignments/${id}`)),
};

// ---- Students & Parents (Sprint 3)

export const studentsApi = {
  listParents: async (search?: string) =>
    (await api.get<ApiEnvelope<{ parents: ParentOption[] }>>('/students/parents', { params: search ? { search } : undefined }))
      .data.data.parents,
  list: async (params?: {
    page?: number;
    limit?: number;
    gradeId?: string;
    streamId?: string;
    status?: StudentStatus;
    gender?: Gender;
    boardingStatus?: BoardingStatus;
    search?: string;
  }) => (await api.get<ApiEnvelope<PaginatedStudents>>('/students', { params })).data.data,
  get: async (id: string) =>
    (await api.get<ApiEnvelope<{ student: Student; siblings: StudentSibling[] }>>(`/students/${id}`)).data.data,
  admit: async (payload: AdmitStudentPayload) =>
    (await api.post<ApiEnvelope<AdmitStudentResponse> & { message: string }>('/students', payload)).data,
  update: async (id: string, payload: UpdateStudentPayload) =>
    (await api.patch<ApiEnvelope<{ student: Student }>>(`/students/${id}`, payload)).data.data.student,
  promote: async (payload: PromoteStudentsPayload) =>
    (await api.post<ApiEnvelope<PromoteStudentsResult> & { message: string }>('/students/promote', payload)).data,
};

async function downloadCsvBlob(
  url: string,
  params: Record<string, unknown>,
  fallbackFilename: string,
): Promise<{ blob: Blob; filename: string }> {
  try {
    const res = await api.get<Blob>(url, { params, responseType: 'blob' });
    const disposition = String(res.headers['content-disposition'] ?? '');
    const match = disposition.match(/filename="?([^"]+)"?/i);
    const filename = match?.[1] ?? fallbackFilename;
    return { blob: res.data, filename };
  } catch (err) {
    if (axios.isAxiosError(err) && typeof Blob !== 'undefined' && err.response?.data instanceof Blob) {
      const text = await err.response.data.text().catch(() => '');
      if (text) {
        try {
          const parsed = JSON.parse(text) as { message?: string };
          if (parsed?.message) throw new Error(parsed.message);
        } catch (parseErr) {
          if (parseErr instanceof Error && !(parseErr instanceof SyntaxError)) {
            throw parseErr;
          }
        }
      }
    }
    throw err;
  }
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}

// ---- Finance & Paystack (Sprint 4 + Manual-First Upgrade)

export const financeApi = {
  // Settings (payment accounts, confirmation contact, onlinePaymentsEnabled)
  getSettings: async () =>
    (await api.get<ApiEnvelope<{ settings: FinanceSettings }>>('/finance/settings')).data.data.settings,
  updateSettings: async (
    payload: Omit<FinanceSettings, '_id' | 'schoolId' | 'createdAt' | 'updatedAt' | 'onlinePaymentsEnabled'> & {
      onlinePaymentsEnabled?: boolean;
    },
  ) =>
    (await api.put<ApiEnvelope<{ settings: FinanceSettings }> & { message: string }>('/finance/settings', payload))
      .data,

  // Fee structures
  listFeeStructures: async (params?: { academicYearId?: string; termName?: TermName; level?: CurriculumLevel }) =>
    (await api.get<ApiEnvelope<{ feeStructures: FeeStructure[] }>>('/finance/fee-structures', { params })).data.data
      .feeStructures,
  createFeeStructure: async (payload: CreateFeeStructurePayload) =>
    (await api.post<ApiEnvelope<{ feeStructure: FeeStructure }>>('/finance/fee-structures', payload)).data.data
      .feeStructure,
  cloneFeeStructures: async (payload: CloneFeeStructuresPayload) =>
    (await api.post<ApiEnvelope<CloneFeeStructuresResult> & { message: string }>('/finance/fee-structures/clone', payload))
      .data,
  updateFeeStructure: async (id: string, payload: UpdateFeeStructurePayload) =>
    (await api.patch<ApiEnvelope<{ feeStructure: FeeStructure }>>(`/finance/fee-structures/${id}`, payload)).data
      .data.feeStructure,
  deleteFeeStructure: async (id: string) => void (await api.delete(`/finance/fee-structures/${id}`)),

  // Invoices & extra/ad-hoc fees
  generateInvoices: async (payload: GenerateInvoicesPayload) =>
    (await api.post<ApiEnvelope<GenerateInvoicesResult> & { message: string }>('/finance/invoices/generate', payload))
      .data,
  createExtraFee: async (payload: CreateExtraFeePayload) =>
    (await api.post<ApiEnvelope<CreateExtraFeeResult> & { message: string }>('/finance/extra-fees', payload)).data,
  listInvoices: async (params?: {
    page?: number;
    limit?: number;
    academicYearId?: string;
    termName?: TermName;
    status?: InvoiceStatus;
    category?: InvoiceCategory;
    gradeId?: string;
    studentId?: string;
    search?: string;
  }) => (await api.get<ApiEnvelope<PaginatedInvoices>>('/finance/invoices', { params })).data.data,
  voidInvoice: async (id: string) =>
    (await api.patch<ApiEnvelope<{ invoice: Invoice }>>(`/finance/invoices/${id}/void`)).data.data.invoice,

  // Payments & Paystack
  recordManualPayment: async (payload: ManualPaymentPayload) =>
    (await api.post<ApiEnvelope<{ payment: Payment; invoice: Invoice }> & { message: string }>(
      '/finance/payments/manual',
      payload,
    )).data,
  reversePayment: async (id: string, reason: string) =>
    (await api.post<ApiEnvelope<{ payment: Payment; invoice: Invoice }> & { message: string }>(
      `/finance/payments/${id}/reverse`,
      { reason },
    )).data,
  resolvePayment: async (id: string, resolutionNote: string) =>
    (await api.patch<ApiEnvelope<{ payment: Payment }> & { message: string }>(
      `/finance/payments/${id}/resolve`,
      { resolutionNote },
    )).data,
  initializePaystack: async (payload: { invoiceId: string; amount: number; email?: string }) =>
    (await api.post<ApiEnvelope<PaystackInitResponse>>('/finance/payments/paystack/initialize', payload)).data.data,
  verifyPaystack: async (reference: string) =>
    (await api.get<ApiEnvelope<PaystackVerifyResponse> & { message: string }>(
      `/finance/paystack/verify/${encodeURIComponent(reference)}`,
    )).data,
  listPayments: async (params?: {
    page?: number;
    limit?: number;
    method?: PaymentMethod;
    status?: PaymentStatus;
    invoiceId?: string;
    studentId?: string;
    search?: string;
  }) => (await api.get<ApiEnvelope<PaginatedPayments>>('/finance/payments', { params })).data.data,

  // Statements, parent portal & CSV exports
  getStatement: async (studentId: string) =>
    (await api.get<ApiEnvelope<LearnerStatementResponse>>(`/finance/statement/${studentId}`)).data.data,
  getParentPortal: async () =>
    (await api.get<ApiEnvelope<ParentPortalResponse>>('/finance/parent-portal')).data.data,
  downloadPaymentsCsv: async (params?: {
    from?: string;
    to?: string;
    method?: PaymentMethod;
    status?: PaymentStatus;
  }) => downloadCsvBlob('/finance/export/payments', params ?? {}, 'Payments-Ledger.csv'),
  downloadArrearsCsv: async (params?: {
    academicYearId?: string;
    termName?: TermName;
    gradeId?: string;
    includeOptional?: boolean;
  }) => downloadCsvBlob('/finance/export/arrears', params ?? {}, 'Fee-Arrears.csv'),
};

// ---- CBE Assessments, Report Cards & Portfolios (Sprint 5)

export const assessmentsApi = {
  getGrid: async (params: {
    academicYearId: string;
    termName: TermName;
    streamId: string;
    learningAreaId: string;
    assessmentType: AssessmentType;
    strandName?: string;
  }) => (await api.get<ApiEnvelope<AssessmentGridResponse>>('/assessments/grid', { params })).data.data,

  bulkUpsert: async (payload: BulkUpsertAssessmentsPayload) =>
    (
      await api.post<
        ApiEnvelope<{ upsertedCount: number; modifiedCount: number; matchedCount: number; totalSaved: number }> & {
          message: string;
        }
      >('/assessments/bulk-upsert', payload)
    ).data,

  listStaffReportCards: async (params?: {
    academicYearId?: string;
    termName?: TermName;
    gradeId?: string;
    streamId?: string;
  }) => (await api.get<ApiEnvelope<StaffReportCardsResponse>>('/assessments/report-cards', { params })).data.data,

  listParentReportCards: async () =>
    (await api.get<ApiEnvelope<ParentReportCardsResponse>>('/assessments/report-cards')).data.data,

  getReportCard: async (studentId: string, params?: { academicYearId?: string; termName?: TermName }) =>
    (await api.get<ApiEnvelope<ReportCardResponse>>(`/assessments/report-card/${studentId}`, { params })).data.data,

  updateReportRemarks: async (
    studentId: string,
    payload: {
      academicYearId: string;
      termName: TermName;
      classTeacherRemark?: string | null;
      headTeacherRemark?: string | null;
      nextTermOpensOn?: string | null;
      isPublished?: boolean;
    },
  ) =>
    (
      await api.put<ApiEnvelope<{ termReport: TermReport }> & { message: string }>(
        `/assessments/report-card/${studentId}/remarks`,
        payload,
      )
    ).data,

  publishStreamReports: async (payload: {
    academicYearId: string;
    termName: TermName;
    streamId: string;
    isPublished: boolean;
  }) =>
    (
      await api.post<ApiEnvelope<{ count: number; isPublished: boolean }> & { message: string }>(
        '/assessments/report-cards/publish',
        payload,
      )
    ).data,

  getReadiness: async (params: { academicYearId: string; termName: TermName; streamId: string }) =>
    (await api.get<ApiEnvelope<StreamReadinessResponse>>('/assessments/readiness', { params })).data.data,

  autoDraftRemarks: async (payload: AutoRemarksPayload) =>
    (
      await api.post<ApiEnvelope<AutoRemarksResult> & { message: string }>(
        '/assessments/report-cards/auto-remarks',
        payload,
      )
    ).data,

  getStreamPrint: async (params: { academicYearId: string; termName: TermName; streamId: string }) =>
    (await api.get<ApiEnvelope<StreamPrintResponse>>('/assessments/report-cards/stream-print', { params })).data.data,

  downloadKnecCsv: async (params: {
    academicYearId: string;
    termName: TermName;
    gradeId: string;
    streamId?: string;
  }) => downloadCsvBlob('/assessments/export/knec', params, `KNEC-CBA-${params.termName.replace(/\s+/g, '_')}.csv`),

  listPortfolios: async (params?: {
    studentId?: string;
    learningAreaId?: string;
    academicYearId?: string;
    termName?: TermName;
    page?: number;
    limit?: number;
  }) => (await api.get<ApiEnvelope<PaginatedPortfolios>>('/assessments/portfolios', { params })).data.data,

  createPortfolio: async (payload: CreatePortfolioPayload) =>
    (await api.post<ApiEnvelope<{ item: PortfolioItem }>>('/assessments/portfolios', payload)).data.data.item,

  deletePortfolio: async (id: string) => void (await api.delete(`/assessments/portfolios/${id}`)),
};

// ---- Attendance, Announcements & Dashboard Overview (Sprint 6)

export const attendanceApi = {
  getSheet: async (params: {
    streamId: string;
    date: string;
    session: AttendanceSession;
    learningAreaId?: string;
  }) => (await api.get<ApiEnvelope<AttendanceSheetResponse>>('/attendance/sheet', { params })).data.data,

  bulkUpsert: async (payload: BulkUpsertAttendancePayload) =>
    (
      await api.post<
        ApiEnvelope<{ upsertedCount: number; modifiedCount: number; totalSaved: number }> & {
          message: string;
        }
      >('/attendance/bulk-upsert', payload)
    ).data,

  getParentSummary: async (params?: { studentId?: string; from?: string; to?: string; termName?: TermName }) =>
    (await api.get<ApiEnvelope<ParentAttendanceSummaryResponse>>('/attendance/summary', { params })).data.data,

  getStaffSummary: async (params?: {
    from?: string;
    to?: string;
    gradeId?: string;
    streamId?: string;
    session?: AttendanceSession;
  }) => (await api.get<ApiEnvelope<StaffAttendanceSummaryResponse>>('/attendance/summary', { params })).data.data,
};

export const announcementsApi = {
  list: async () => (await api.get<ApiEnvelope<{ announcements: Announcement[] }>>('/announcements')).data.data.announcements,
  create: async (payload: CreateAnnouncementPayload) =>
    (await api.post<ApiEnvelope<{ announcement: Announcement }>>('/announcements', payload)).data.data.announcement,
  delete: async (id: string) => void (await api.delete(`/announcements/${id}`)),
};

export const dashboardApi = {
  overview: async () => (await api.get<ApiEnvelope<DashboardOverview>>('/dashboard/overview')).data.data,
};
