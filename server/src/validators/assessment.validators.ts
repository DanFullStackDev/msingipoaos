import { z } from 'zod';
import { ASSESSMENT_TYPES, CBE_RUBRICS, TERM_NAMES } from '../constants';

const objectIdString = (label: string) =>
  z.string({ error: `${label} is required` }).regex(/^[a-fA-F0-9]{24}$/, `Invalid ${label}`);

const optionalTrimmed = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

const nullableTrimmed = (max = 600) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v ? v : null));

export const bulkUpsertAssessmentsSchema = z.object({
  academicYearId: objectIdString('academic year'),
  termName: z.enum(TERM_NAMES, { error: 'Select a valid term' }),
  streamId: objectIdString('stream'),
  learningAreaId: objectIdString('learning area'),
  assessmentType: z.enum(ASSESSMENT_TYPES).default('FORMATIVE'),
  strandName: z
    .string()
    .trim()
    .max(160)
    .optional()
    .transform((v) => v ?? ''),
  subStrandName: optionalTrimmed(160),
  entries: z
    .array(
      z.object({
        studentId: objectIdString('student'),
        rubric: z.enum(CBE_RUBRICS, { error: 'Rubric must be EE, ME, AE, or BE' }),
        scorePercentage: z
          .union([
            z.literal(''),
            z.null(),
            z.coerce.number().min(0, 'Score must be 0–100').max(100, 'Score must be 0–100'),
          ])
          .optional()
          .transform((v) => (v === undefined ? undefined : v === '' || v === null ? null : v)),
        teacherRemark: nullableTrimmed(300),
      }),
    )
    .min(1, 'Provide at least one assessment entry')
    .max(200, 'Too many entries in one request')
    .transform((entries) => {
      const deduped = new Map<string, (typeof entries)[number]>();
      for (const e of entries) deduped.set(e.studentId, e);
      return [...deduped.values()];
    }),
});

export const updateReportRemarksSchema = z.object({
  academicYearId: objectIdString('academic year'),
  termName: z.enum(TERM_NAMES, { error: 'Select a valid term' }),
  classTeacherRemark: nullableTrimmed(600),
  headTeacherRemark: nullableTrimmed(600),
  nextTermOpensOn: z
    .union([z.literal(''), z.null(), z.coerce.date({ error: 'Invalid date' })])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === '' || v === null ? null : v)),
  isPublished: z.boolean().optional(),
});

export const publishReportsSchema = z.object({
  academicYearId: objectIdString('academic year'),
  termName: z.enum(TERM_NAMES, { error: 'Select a valid term' }),
  streamId: objectIdString('stream'),
  isPublished: z.boolean().default(true),
});

export const autoRemarksSchema = z.object({
  academicYearId: objectIdString('academic year'),
  termName: z.enum(TERM_NAMES, { error: 'Select a valid term' }),
  streamId: objectIdString('stream'),
  target: z.enum(['CLASS_TEACHER', 'HEAD_TEACHER'], {
    error: 'Target must be CLASS_TEACHER or HEAD_TEACHER',
  }),
});

export const createPortfolioSchema = z.object({
  studentId: objectIdString('student'),
  academicYearId: objectIdString('academic year').optional(),
  termName: z.enum(TERM_NAMES, { error: 'Select a valid term' }),
  learningAreaId: objectIdString('learning area'),
  strandName: optionalTrimmed(120),
  title: z
    .string({ error: 'Title is required' })
    .trim()
    .min(2, 'Title must be at least 2 characters')
    .max(140, 'Title is too long'),
  description: optionalTrimmed(1000),
  evidenceUrl: z
    .string()
    .trim()
    .url('Enter a valid URL starting with http:// or https://')
    .refine((u) => /^https?:\/\//i.test(u), 'URL must start with http:// or https://')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  rubric: z
    .enum(CBE_RUBRICS)
    .optional()
    .or(z.literal('').transform(() => undefined)),
});
