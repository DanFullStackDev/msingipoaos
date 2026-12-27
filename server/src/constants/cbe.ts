import type { SchoolLevel } from './index';

/** Fine-grained CBE curriculum levels (see PROJECT_SPEC.md §3). */
export const CURRICULUM_LEVELS = ['PRE_PRIMARY', 'LOWER_PRIMARY', 'UPPER_PRIMARY', 'JUNIOR_SCHOOL'] as const;
export type CurriculumLevel = (typeof CURRICULUM_LEVELS)[number];

export const TERM_NAMES = ['Term 1', 'Term 2', 'Term 3'] as const;
export type TermName = (typeof TERM_NAMES)[number];

export const ACADEMIC_YEAR_STATUSES = ['ACTIVE', 'ARCHIVED'] as const;
export type AcademicYearStatus = (typeof ACADEMIC_YEAR_STATUSES)[number];

/** Which curriculum levels a school-level offering expands into. */
export const SCHOOL_LEVEL_TO_CURRICULUM_LEVELS: Record<SchoolLevel, CurriculumLevel[]> = {
  PRE_PRIMARY: ['PRE_PRIMARY'],
  PRIMARY: ['LOWER_PRIMARY', 'UPPER_PRIMARY'],
  JUNIOR_SCHOOL: ['JUNIOR_SCHOOL'],
};

export interface GradeDef {
  name: string;
  order: number;
  level: CurriculumLevel;
}

/** PP1 → Grade 9, order 1..11. The only grades the platform supports. */
export const GRADE_CATALOG: readonly GradeDef[] = [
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

export const GRADE_NAMES = GRADE_CATALOG.map((g) => g.name) as [string, ...string[]];

export interface LearningAreaDef {
  name: string;
  code: string;
}

/** Default KICD CBE learning areas per curriculum level. */
export const LEARNING_AREA_CATALOG: Record<CurriculumLevel, LearningAreaDef[]> = {
  PRE_PRIMARY: [
    { name: 'Language Activities', code: 'LANG' },
    { name: 'Mathematical Activities', code: 'MATH' },
    { name: 'Environmental Activities', code: 'ENV' },
    { name: 'Psychomotor & Creative Activities', code: 'PSY-CRE' },
    { name: 'Religious Education Activities', code: 'REL' },
  ],
  LOWER_PRIMARY: [
    { name: 'English', code: 'ENG' },
    { name: 'Kiswahili', code: 'KISW' },
    { name: 'Mathematics', code: 'MATH' },
    { name: 'Environmental Activities', code: 'ENV' },
    { name: 'Hygiene & Nutrition', code: 'HYG-NUT' },
    { name: 'Religious Education', code: 'REL' },
    { name: 'Creative Activities', code: 'CRE' },
  ],
  UPPER_PRIMARY: [
    { name: 'English', code: 'ENG' },
    { name: 'Kiswahili', code: 'KISW' },
    { name: 'Mathematics', code: 'MATH' },
    { name: 'Science & Technology', code: 'SCI-TECH' },
    { name: 'Agriculture & Nutrition', code: 'AGR-NUT' },
    { name: 'Social Studies', code: 'SST' },
    { name: 'Religious Education', code: 'REL' },
    { name: 'Creative Arts', code: 'CRE-ARTS' },
  ],
  JUNIOR_SCHOOL: [
    { name: 'English', code: 'ENG' },
    { name: 'Kiswahili', code: 'KISW' },
    { name: 'Mathematics', code: 'MATH' },
    { name: 'Integrated Science', code: 'INT-SCI' },
    { name: 'Pre-Technical Studies', code: 'PRE-TECH' },
    { name: 'Social Studies', code: 'SST' },
    { name: 'Agriculture & Nutrition', code: 'AGR-NUT' },
    { name: 'Creative Arts & Sports', code: 'CAS' },
    { name: 'Religious Education', code: 'REL' },
  ],
};

/** 4-point CBE assessment rubric (see PROJECT_SPEC.md §4). */
export const CBE_RUBRICS = ['EE', 'ME', 'AE', 'BE'] as const;
export type CbeRubric = (typeof CBE_RUBRICS)[number];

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

export const ASSESSMENT_TYPES = ['FORMATIVE', 'SUMMATIVE', 'SBA', 'PRACTICAL', 'CSL'] as const;
export type AssessmentType = (typeof ASSESSMENT_TYPES)[number];

/** Converts average rubric points (1.0–4.0) to overall CBE rubric level. */
export function pointsToRubric(avg: number): CbeRubric {
  if (avg >= 3.5) return 'EE';
  if (avg >= 2.5) return 'ME';
  if (avg >= 1.5) return 'AE';
  return 'BE';
}
