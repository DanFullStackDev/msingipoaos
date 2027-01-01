import { z } from 'zod';
import { SCHOOL_LEVELS, SUBSCRIPTION_STATUSES } from '../constants';
import { isValidPhone, normalizeKenyanPhone } from '../utils/phone';

const HTTP_URL_REGEX = /^https?:\/\//i;
const PHONE_ERR_MSG = 'Enter a valid phone number (e.g. 0712 345 678 or +254712345678)';

const optionalCreatePhone = z
  .string()
  .trim()
  .optional()
  .superRefine((v, ctx) => {
    if (v && !isValidPhone(v)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: PHONE_ERR_MSG });
    }
  })
  .transform((v) => (v ? normalizeKenyanPhone(v) : undefined));

const patchNullablePhone = z
  .string()
  .trim()
  .nullable()
  .optional()
  .superRefine((v, ctx) => {
    if (v && !isValidPhone(v)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: PHONE_ERR_MSG });
    }
  })
  .transform((v) => (v === undefined ? undefined : v ? normalizeKenyanPhone(v) : null));

const optionalCreateHttpUrl = z
  .string()
  .trim()
  .optional()
  .superRefine((v, ctx) => {
    if (!v) return;
    if (v.length > 500) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'URL must be 500 characters or less' });
    } else if (!HTTP_URL_REGEX.test(v)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'URL must start with http:// or https://' });
    }
  })
  .transform((v) => (v ? v : undefined));

const patchNullableHttpUrl = z
  .string()
  .trim()
  .nullable()
  .optional()
  .superRefine((v, ctx) => {
    if (!v) return;
    if (v.length > 500) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'URL must be 500 characters or less' });
    } else if (!HTTP_URL_REGEX.test(v)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'URL must start with http:// or https://' });
    }
  })
  .transform((v) => (v === undefined ? undefined : v ? v : null));

const patchNullableEmail = z
  .string()
  .trim()
  .toLowerCase()
  .nullable()
  .optional()
  .superRefine((v, ctx) => {
    if (v && !z.string().email().safeParse(v).success) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter a valid email address' });
    }
  })
  .transform((v) => (v === undefined ? undefined : v ? v : null));

const patchNullableString = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v ? v : null));

export const createSchoolSchema = z.object({
  name: z.string().trim().min(2, 'School name is required').max(120),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{3,12}$/, 'Code must be 3-12 characters (letters, numbers, - or _)'),
  email: z
    .string()
    .trim()
    .toLowerCase()
    .email('Enter a valid school email')
    .optional()
    .or(z.literal('').transform(() => undefined)),
  phone: optionalCreatePhone,
  address: z
    .string()
    .trim()
    .max(240)
    .optional()
    .transform((v) => (v ? v : undefined)),
  logoUrl: optionalCreateHttpUrl,
  levelsOffered: z
    .array(z.enum(SCHOOL_LEVELS))
    .min(1, 'Select at least one level')
    .transform((l) => [...new Set(l)]),
  admin: z.object({
    firstName: z.string().trim().min(1, 'First name is required').max(80),
    lastName: z.string().trim().min(1, 'Last name is required').max(80),
    email: z.string().trim().toLowerCase().email('Enter a valid admin email'),
    phone: optionalCreatePhone,
    password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  }),
});

export const updateSchoolSchema = z
  .object({
    name: z.string().trim().min(2, 'School name must be at least 2 characters').max(120).optional(),
    email: patchNullableEmail,
    phone: patchNullablePhone,
    address: patchNullableString(240),
    logoUrl: patchNullableHttpUrl,
    levelsOffered: z
      .array(z.enum(SCHOOL_LEVELS))
      .min(1, 'Select at least one level')
      .transform((l) => [...new Set(l)])
      .optional(),
  })
  .refine((d) => Object.values(d).some((v) => v !== undefined), {
    message: 'Provide at least one field to update',
  });

export const updateSchoolStatusSchema = z
  .object({
    subscriptionStatus: z.enum(SUBSCRIPTION_STATUSES).optional(),
    isActive: z.boolean().optional(),
    suspensionReason: z
      .string()
      .trim()
      .max(300, 'Suspension reason must be 300 characters or less')
      .nullable()
      .optional(),
  })
  .refine((d) => d.subscriptionStatus !== undefined || d.isActive !== undefined, {
    message: 'Provide subscriptionStatus or isActive',
  });

export const resetAdminPasswordSchema = z.preprocess(
  (v) => v ?? {},
  z.object({
    password: z.string().min(8, 'Password must be at least 8 characters').max(128).optional(),
  }),
);
