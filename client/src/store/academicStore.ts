import { create } from 'zustand';
import type { CurrentAcademicContext } from '@/types';

interface AcademicState {
  /** Active academic year + term for the signed-in school (shown in the navbar). */
  current: CurrentAcademicContext | null;
  loaded: boolean;
  setCurrent: (c: CurrentAcademicContext) => void;
  reset: () => void;
}

export const useAcademicStore = create<AcademicState>()((set) => ({
  current: null,
  loaded: false,
  setCurrent: (current) => set({ current, loaded: true }),
  reset: () => set({ current: null, loaded: false }),
}));
