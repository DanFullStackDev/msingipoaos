import { z } from 'zod';
import { CREATABLE_STAFF_ROLES } from '../constants';

const trimmed = (label: string, max = 80) =>
  z.string({ error: `${label} is required` }).trim().min(1, `${label} is required`).max(max, `${label} is too long`);

const optionalTrimmed = (max = 40) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => (v ? v : undefined));

const objectIdString = (label: string) =>
  z.string({ error: `${label} is required` }).regex(/^[a-fA-F0-9]{24}$/, `Invalid ${label}`);

export const createStaffSchema = z.object({
  firstName: trimmed('First name', 60),
  lastName: trimmed('Last name', 60),
  email: z.string({ error: 'Email is required' }).trim().toLowerCase().email('Enter a valid email'),
  phone: optionalTrimmed(30),
  role: z.enum(CREATABLE_STAFF_ROLES, { error: 'Select a valid staff role' }),
  password: z.string({ error: 'Password is required' }).min(8, 'Password must be at least 8 characters'),
});

export const updateStaffSchema = z
  .object({
    firstName: trimmed('First name', 60).optional(),
    lastName: trimmed('Last name', 60).optional(),
    phone: z
      .string()
      .trim()
      .max(30)
      .nullable()
      .optional()
      .transform((v) => (v === null || v === '' ? null : v)),
    role: z.enum(CREATABLE_STAFF_ROLES, { error: 'Select a valid staff role' }).optional(),
    isActive: z.boolean().optional(),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .optional()
      .or(z.literal('').transform(() => undefined)),
  })
  .refine((v) => Object.values(v).some((val) => val !== undefined), { message: 'Nothing to update' });

export const createAssignmentSchema = z.object({
  academicYearId: objectIdString('academic year').optional(),
  teacherId: objectIdString('teacher'),
  gradeId: objectIdString('grade'),
  streamId: objectIdString('stream'),
  learningAreaId: objectIdString('learning area'),
});
