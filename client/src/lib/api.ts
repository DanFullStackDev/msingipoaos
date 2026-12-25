import axios, { AxiosError } from 'axios';
import { useAuthStore } from '@/store/authStore';
import type {
  ApiEnvelope,
  AuthUser,
  LoginResponse,
  OnboardSchoolPayload,
  School,
  SchoolSummary,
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
