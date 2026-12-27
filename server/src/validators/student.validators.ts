import { z } from 'zod';
import { BOARDING_STATUSES, GENDERS, GUARDIAN_RELATIONSHIPS, STUDENT_STATUSES } from '../constants';
import { isValidPhone, normalizeKenyanPhone } from '../utils/phone';

const trimmed = (label: string, max = 80) =>
  z.string({ error: `${label} is required` }).trim().min(1, `${label} is required`).max(max, `${label} is too long`);

const optionalTrimmed = (max = 80) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

const nullableTrimmed = (max = 80) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v ? v : null));

const objectIdString = (label: string) =>
  z.string({ error: `${label} is required` }).regex(/^[a-fA-F0-9]{24}$/, `Invalid ${label}`);

const existingGuardianSchema = z.object({
  mode: z.literal('EXISTING').optional(),
  parentUserId: objectIdString('parent'),
  relationship: z.enum(GUARDIAN_RELATIONSHIPS, { error: 'Select a valid relationship' }),
});

const newGuardianSchema = z.object({
  mode: z.literal('NEW').optional(),
  firstName: trimmed('Guardian first name', 60),
  lastName: trimmed('Guardian last name', 60),
  email: z.string({ error: 'Guardian email is required' }).trim().toLowerCase().email('Enter a valid guardian email'),
  phone: trimmed('Guardian phone', 30)
    .refine((v) => isValidPhone(v), 'Enter a valid Kenyan or international phone number (e.g. 0712345678)')
    .transform((v) => normalizeKenyanPhone(v)),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  relationship: z.enum(GUARDIAN_RELATIONSHIPS, { error: 'Select a valid relationship' }),
});

export const admitStudentSchema = z.object({
  admissionNumber: trimmed('Admission number', 30).transform((v) => v.toUpperCase()),
  upi: optionalTrimmed(30).transform((v) => (v ? v.toUpperCase() : undefined)),
  birthCertificateNumber: optionalTrimmed(40),
  firstName: trimmed('First name', 60),
  middleName: optionalTrimmed(60),
  lastName: trimmed('Last name', 60),
  gender: z.enum(GENDERS, { error: 'Select gender' }),
  dateOfBirth: z.coerce.date({ error: 'Date of birth must be a valid date' }),
  photoUrl: optionalTrimmed(500),
  currentGradeId: objectIdString('grade'),
  currentStreamId: objectIdString('stream'),
  admissionDate: z.coerce.date({ error: 'Admission date must be a valid date' }).optional(),
  boardingStatus: z.enum(BOARDING_STATUSES).default('DAY'),
  medicalNotes: optionalTrimmed(1000),
  guardian: z.union([existingGuardianSchema, newGuardianSchema]),
});

export const updateStudentSchema = z
  .object({
    admissionNumber: trimmed('Admission number', 30)
      .transform((v) => v.toUpperCase())
      .optional(),
    upi: nullableTrimmed(30).transform((v) => (v === undefined ? undefined : v ? v.toUpperCase() : null)),
    birthCertificateNumber: nullableTrimmed(40),
    firstName: trimmed('First name', 60).optional(),
    middleName: nullableTrimmed(60),
    lastName: trimmed('Last name', 60).optional(),
    gender: z.enum(GENDERS).optional(),
    dateOfBirth: z.coerce.date({ error: 'Date of birth must be a valid date' }).optional(),
    photoUrl: nullableTrimmed(500),
    currentGradeId: objectIdString('grade').optional(),
    currentStreamId: objectIdString('stream').optional(),
    boardingStatus: z.enum(BOARDING_STATUSES).optional(),
    medicalNotes: nullableTrimmed(1000),
    status: z.enum(STUDENT_STATUSES).optional(),
  })
  .refine((v) => Object.values(v).some((val) => val !== undefined), { message: 'Nothing to update' });

export const promoteStudentsSchema = z
  .object({
    action: z.enum(['PROMOTE', 'GRADUATE']),
    studentIds: z.array(objectIdString('student')).min(1).optional(),
    sourceStreamId: objectIdString('source stream').optional(),
    targetGradeId: objectIdString('target grade').optional(),
    targetStreamId: objectIdString('target stream').optional(),
    allowSkip: z.boolean().optional().default(false),
  })
  .superRefine((v, ctx) => {
    if (!v.studentIds && !v.sourceStreamId) {
      ctx.addIssue({ code: 'custom', message: 'Provide either selected students or a source stream' });
    }
    if (v.action === 'PROMOTE') {
      if (!v.targetGradeId) ctx.addIssue({ code: 'custom', path: ['targetGradeId'], message: 'Target grade is required' });
      if (!v.targetStreamId) ctx.addIssue({ code: 'custom', path: ['targetStreamId'], message: 'Target stream is required' });
    }
  });
