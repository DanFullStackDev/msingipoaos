import axios, { AxiosError } from 'axios';
import { useAuthStore } from '@/store/authStore';
import type {
  AcademicYear,
  AdmitStudentPayload,
  AdmitStudentResponse,
  ApiEnvelope,
  AssignmentsResponse,
  AuthUser,
  BoardingStatus,
  CreateAssignmentPayload,
  CreateStaffPayload,
  CurrentAcademicContext,
  CurriculumLevel,
  Gender,
  Grade,
  LearningArea,
  LoginResponse,
  OnboardSchoolPayload,
  PaginatedStudents,
  ParentOption,
  PromoteStudentsPayload,
  PromoteStudentsResult,
  Role,
  School,
  SchoolSummary,
  SeedCbeResult,
  StaffMember,
  Stream,
  Student,
  StudentSibling,
  StudentStatus,
  TeacherAssignment,
  TeacherOption,
  TermName,
  UpdateStaffPayload,
  UpdateStudentPayload,
  YearPayload,
} from '@/types';

const baseURL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:5000/api/v1';

export const api = axios.create({
  baseURL,
  headers: { 'Content-Type': 'application/json' },
  timeout: 20_000,
});

// Attach JWT to every request.
api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().token;
  if (token) config.headers.set('Authorization', `Bearer ${token}`);
  return config;
});

// On 401 (expired/invalid session) clear auth and redirect to /login.
// The login call itself legitimately returns 401 for bad credentials, so skip it.
api.interceptors.response.use(
  (res) => res,
  (error: AxiosError) => {
    const isLoginCall = error.config?.url?.includes('/auth/login');
    if (error.response?.status === 401 && !isLoginCall && typeof window !== 'undefined') {
      useAuthStore.getState().logout();
      if (window.location.pathname !== '/login') {
        window.location.assign('/login?expired=1');
      }
    }
    return Promise.reject(error);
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
  return fallback;
}

// ---- Typed endpoints -------------------------------------------------------

export const authApi = {
  login: async (email: string, password: string) => {
    const { data } = await api.post<ApiEnvelope<LoginResponse>>('/auth/login', { email, password });
    return data.data;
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

  // grades & streams
  seedCbe: async () => (await api.post<ApiEnvelope<SeedCbeResult> & { message: string }>('/academics/seed-cbe')).data,
  listGrades: async () => (await api.get<ApiEnvelope<{ grades: Grade[] }>>('/academics/grades')).data.data.grades,
  listStreams: async () => (await api.get<ApiEnvelope<{ streams: Stream[] }>>('/academics/streams')).data.data.streams,
  listTeachers: async () =>
    (await api.get<ApiEnvelope<{ teachers: TeacherOption[] }>>('/academics/teachers')).data.data.teachers,
  createStream: async (payload: StreamInput) =>
    (await api.post<ApiEnvelope<{ stream: Stream }>>('/academics/streams', payload)).data.data.stream,
  updateStream: async (id: string, payload: StreamInput) =>
    (await api.patch<ApiEnvelope<{ stream: Stream }>>(`/academics/streams/${id}`, payload)).data.data.stream,
  deleteStream: async (id: string) => void (await api.delete(`/academics/streams/${id}`)),

  // learning areas, strands, sub-strands
  listLearningAreas: async () =>
    (await api.get<ApiEnvelope<{ learningAreas: LearningArea[] }>>('/academics/learning-areas')).data.data.learningAreas,
  createLearningArea: async (payload: LearningAreaInput) =>
    (await api.post<ApiEnvelope<{ learningArea: LearningArea }>>('/academics/learning-areas', payload)).data.data
      .learningArea,
  updateLearningArea: async (id: string, payload: Partial<Omit<LearningAreaInput, 'level'>>) =>
    (await api.patch<ApiEnvelope<{ learningArea: LearningArea }>>(`/academics/learning-areas/${id}`, payload)).data
      .data.learningArea,
  deleteLearningArea: async (id: string) => void (await api.delete(`/academics/learning-areas/${id}`)),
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
