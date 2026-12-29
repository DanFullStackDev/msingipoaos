import { z } from 'zod';
import { CURRICULUM_LEVELS, GRADE_NAMES, TERM_NAMES } from '../constants';

// NOTE: none of these schemas accept `schoolId`. Zod strips unknown keys, so any
// schoolId sent by a client is discarded; the tenant always comes from the JWT.

const trimmed = (label: string, max = 80) =>
  z.string({ error: `${label} is required` }).trim().min(1, `${label} is required`).max(max, `${label} is too long`);

// ---------------------------------------------------------------- Academic years

const dateField = (label: string) =>
  z.coerce.date({ error: `${label} must be a valid date` });

const termInput = z.object({
  name: z.enum(TERM_NAMES),
  startDate: dateField('Start date'),
  endDate: dateField('End date'),
});

const termsInput = z
  .array(termInput)
  .length(3, 'Provide exactly three terms')
  .superRefine((terms, ctx) => {
    const names = new Set(terms.map((t) => t.name));
    if (names.size !== 3) {
      ctx.addIssue({ code: 'custom', message: 'Terms must be Term 1, Term 2 and Term 3 (once each)' });
      return;
    }
    const sorted = [...terms].sort((a, b) => TERM_NAMES.indexOf(a.name) - TERM_NAMES.indexOf(b.name));
    sorted.forEach((t, i) => {
      if (t.endDate <= t.startDate) {
        ctx.addIssue({ code: 'custom', message: `${t.name}: end date must be after start date` });
      }
      const prev = sorted[i - 1];
      if (prev && t.startDate <= prev.endDate) {
        ctx.addIssue({ code: 'custom', message: `${t.name} must start after ${prev.name} ends` });
      }
    });
  })
  .transform((terms) => [...terms].sort((a, b) => TERM_NAMES.indexOf(a.name) - TERM_NAMES.indexOf(b.name)));

export const createYearSchema = z.object({
  name: trimmed('Year name', 30),
  terms: termsInput,
  setAsActive: z.boolean().optional().default(false),
});

export const updateYearSchema = z
  .object({
    name: trimmed('Year name', 30).optional(),
    terms: termsInput.optional(),
    status: z.enum(['ACTIVE', 'ARCHIVED']).optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

export const activateYearSchema = z.object({
  termName: z.enum(TERM_NAMES).optional(),
});

export const rolloverYearSchema = z.object({
  sourceYearId: z.string({ error: 'source academic year is required' }).regex(/^[a-fA-F0-9]{24}$/, 'Invalid source academic year'),
  newYearName: trimmed('New year name', 30),
  terms: termsInput,
  setAsActive: z.boolean().optional().default(true),
  cloneTeacherAssignments: z.boolean().optional().default(true),
});

export const seedCbeSchema = z
  .object({
    includeStarterStrands: z.boolean().optional().default(true),
  })
  .optional()
  .default({ includeStarterStrands: true });

// ---------------------------------------------------------------------- Grades

export const createGradeSchema = z.object({
  name: z.enum(GRADE_NAMES, { error: 'Unknown grade. Use PP1, PP2 or Grade 1 – Grade 9' }),
});

// --------------------------------------------------------------------- Streams

const objectIdString = (label: string) =>
  z.string({ error: `${label} is required` }).regex(/^[a-fA-F0-9]{24}$/, `Invalid ${label}`);

export const createStreamSchema = z.object({
  gradeId: objectIdString('grade'),
  name: trimmed('Stream name', 40),
  capacity: z.coerce.number().int().min(1, 'Capacity must be at least 1').max(200).default(40),
  classTeacherId: objectIdString('class teacher').nullable().optional(),
});

export const bulkCreateStreamsSchema = z.object({
  gradeIds: z
    .array(objectIdString('grade'))
    .max(20, 'Too many grades selected')
    .optional()
    .transform((ids) => (ids && ids.length > 0 ? [...new Set(ids)] : undefined)),
  streamNames: z
    .array(trimmed('Stream name', 40))
    .min(1, 'Provide at least one stream name')
    .max(20, 'Maximum 20 stream names per batch')
    .transform((names) => {
      const seen = new Set<string>();
      return names.filter((n) => {
        const k = n.toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    }),
  capacity: z.coerce.number().int().min(1, 'Capacity must be at least 1').max(200).default(40),
});

export const updateStreamSchema = z
  .object({
    name: trimmed('Stream name', 40).optional(),
    capacity: z.coerce.number().int().min(1, 'Capacity must be at least 1').max(200).optional(),
    classTeacherId: objectIdString('class teacher').nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

// -------------------------------------------------------------- Learning areas

export const strandSchema = z.object({
  name: trimmed('Strand name', 120),
  subStrands: z
    .array(z.string().trim().min(1).max(160))
    .max(50, 'Too many sub-strands')
    .default([])
    .transform((list) => {
      const seen = new Set<string>();
      return list.filter((s) => {
        const k = s.toLowerCase();
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
    }),
});

const strandsArray = z.array(strandSchema).superRefine((strands, ctx) => {
  const names = strands.map((s) => s.name.toLowerCase());
  if (new Set(names).size !== names.length) {
    ctx.addIssue({ code: 'custom', message: 'Strand names must be unique within a learning area' });
  }
});

const codeField = z
  .string({ error: 'Code is required' })
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9-]{2,12}$/, 'Code must be 2–12 characters (letters, numbers or -)');

export const createLearningAreaSchema = z.object({
  name: trimmed('Learning area name', 100),
  code: codeField,
  level: z.enum(CURRICULUM_LEVELS, { error: 'Select a valid CBE level' }),
  isCore: z.boolean().default(true),
  strands: strandsArray.default([]),
});

export const updateLearningAreaSchema = z
  .object({
    name: trimmed('Learning area name', 100).optional(),
    code: codeField.optional(),
    isCore: z.boolean().optional(),
    strands: strandsArray.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update' });

export const levelQuerySchema = z.object({
  level: z.enum(CURRICULUM_LEVELS).optional(),
});
