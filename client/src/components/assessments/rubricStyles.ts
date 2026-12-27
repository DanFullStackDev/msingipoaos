import type { CbeRubric } from '@/types';

export const RUBRIC_BADGE_STYLES: Record<CbeRubric, string> = {
  EE: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  ME: 'bg-blue-50 text-blue-700 ring-1 ring-blue-200',
  AE: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200',
  BE: 'bg-red-50 text-red-700 ring-1 ring-red-200',
};

export const RUBRIC_PILL_ACTIVE: Record<CbeRubric, string> = {
  EE: 'bg-emerald-600 text-white border-emerald-600 shadow-xs',
  ME: 'bg-blue-600 text-white border-blue-600 shadow-xs',
  AE: 'bg-amber-500 text-white border-amber-500 shadow-xs',
  BE: 'bg-red-600 text-white border-red-600 shadow-xs',
};

export const RUBRIC_PILL_IDLE: Record<CbeRubric, string> = {
  EE: 'bg-white text-emerald-700 border-emerald-200 hover:bg-emerald-50',
  ME: 'bg-white text-blue-700 border-blue-200 hover:bg-blue-50',
  AE: 'bg-white text-amber-700 border-amber-200 hover:bg-amber-50',
  BE: 'bg-white text-red-700 border-red-200 hover:bg-red-50',
};
