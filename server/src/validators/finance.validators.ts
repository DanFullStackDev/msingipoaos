import { z } from 'zod';
import {
  CURRICULUM_LEVELS,
  EXTRA_FEE_TARGETS,
  FEE_BOARDING_SCOPES,
  MANUAL_PAYMENT_METHODS,
  PAYMENT_ACCOUNT_TYPES,
  TERM_NAMES,
} from '../constants';
import { isValidPhone, normalizeKenyanPhone } from '../utils/phone';

const optionalTrimmed = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Must be at most ${max} characters`)
    .optional()
    .transform((v) => (v ? v : undefined));

export const normalizePaymentReference = (raw: string): string =>
  raw.trim().replace(/\s+/g, ' ').toUpperCase();

const endOfTodayEAT = (): Date => {
  const eatDate = new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
  return new Date(`${eatDate}T23:59:59.999+03:00`);
};

const optionalPhone = z
  .string()
  .trim()
  .optional()
  .refine((v) => !v || isValidPhone(v), 'Enter a valid phone number (e.g. 0712345678)')
  .transform((v) => (v ? normalizeKenyanPhone(v) : undefined));

const optionalWhatsapp = z
  .string()
  .trim()
  .optional()
  .refine(
    (v) => !v || /^\+\d{10,15}$/.test(normalizeKenyanPhone(v)),
    'WhatsApp number must include country code (e.g. 0712345678 or +254712345678)',
  )
  .transform((v) => (v ? normalizeKenyanPhone(v) : undefined));

const optionalDate = z.preprocess(
  (v) => (v === '' || v === null ? undefined : v),
  z.coerce.date({ error: 'Must be a valid date' }).optional(),
);

const boundedPaidAt = optionalDate
  .refine((d) => !d || d.getTime() <= endOfTodayEAT().getTime(), 'Payment date cannot be in the future')
  .refine(
    (d) => !d || d.getTime() >= Date.now() - 5 * 366 * 86_400_000,
    'Payment date cannot be more than 5 years in the past',
  );

const trimmed = (label: string, max = 100) =>
  z.string({ error: `${label} is required` }).trim().min(1, `${label} is required`).max(max, `${label} is too long`);

const objectIdString = (label: string) =>
  z.string({ error: `${label} is required` }).regex(/^[a-fA-F0-9]{24}$/, `Invalid ${label}`);

export const feeItemSchema = z.object({
  name: trimmed('Item name', 100),
  amount: z.coerce
    .number({ error: 'Amount must be a number' })
    .min(0, 'Amount cannot be negative')
    .max(10_000_000, 'Amount is too large'),
  isOptional: z.boolean().default(false),
});

export const createFeeStructureSchema = z.object({
  academicYearId: objectIdString('academic year').optional(),
  termName: z.enum(TERM_NAMES, { error: 'Select a valid term' }),
  level: z.enum(CURRICULUM_LEVELS, { error: 'Select a valid CBE level' }),
  gradeId: objectIdString('grade').nullable().optional(),
  boardingStatus: z.enum(FEE_BOARDING_SCOPES).default('ALL'),
  items: z.array(feeItemSchema).min(1, 'Add at least one fee item'),
});

export const updateFeeStructureSchema = z
  .object({
    gradeId: objectIdString('grade').nullable().optional(),
    boardingStatus: z.enum(FEE_BOARDING_SCOPES).optional(),
    items: z.array(feeItemSchema).min(1, 'Add at least one fee item').optional(),
  })
  .refine((v) => Object.values(v).some((val) => val !== undefined), { message: 'Nothing to update' });

export const generateInvoicesSchema = z
  .object({
    academicYearId: objectIdString('academic year').optional(),
    termName: z.enum(TERM_NAMES, { error: 'Select a valid term' }),
    level: z.enum(CURRICULUM_LEVELS).optional(),
    gradeId: objectIdString('grade').optional(),
    studentId: objectIdString('student').optional(),
    includeOptionalItems: z.boolean().default(false),
    dueDate: optionalDate,
  })
  .superRefine((v, ctx) => {
    if (!v.level && !v.gradeId && !v.studentId) {
      ctx.addIssue({ code: 'custom', message: 'Select a level, a specific grade, or a single learner' });
    }
  });

export const cloneFeeStructuresSchema = z
  .object({
    sourceAcademicYearId: objectIdString('source academic year'),
    sourceTermName: z.enum(TERM_NAMES, { error: 'Select a valid source term' }),
    targetAcademicYearId: objectIdString('target academic year'),
    targetTermName: z.enum(TERM_NAMES, { error: 'Select a valid target term' }),
  })
  .superRefine((v, ctx) => {
    if (v.sourceAcademicYearId === v.targetAcademicYearId && v.sourceTermName === v.targetTermName) {
      ctx.addIssue({ code: 'custom', message: 'Target year and term must differ from source' });
    }
  });

export const manualPaymentSchema = z.object({
  invoiceId: objectIdString('invoice'),
  amount: z.coerce
    .number({ error: 'Amount must be a number' })
    .positive('Amount must be greater than 0')
    .max(10_000_000, 'Amount is too large'),
  method: z.enum(MANUAL_PAYMENT_METHODS, { error: 'Select a valid payment method' }),
  reference: z
    .string({ error: 'Reference code is required' })
    .trim()
    .min(2, 'Reference code is required')
    .max(100, 'Reference code is too long')
    .transform(normalizePaymentReference),
  paidAt: boundedPaidAt,
  notes: z
    .string()
    .trim()
    .max(500, 'Notes are too long')
    .optional()
    .transform((v) => (v ? v : undefined)),
});

export const reversePaymentSchema = z.object({
  reason: z
    .string({ error: 'Reversal reason is required' })
    .trim()
    .min(3, 'Enter a reversal reason (at least 3 characters)')
    .max(400, 'Reason is too long'),
});

export const resolvePaymentSchema = z.object({
  resolutionNote: z
    .string({ error: 'Resolution note is required' })
    .trim()
    .min(3, 'Enter a resolution note (at least 3 characters)')
    .max(400, 'Note is too long'),
});

export const paystackInitSchema = z.object({
  invoiceId: objectIdString('invoice'),
  amount: z.coerce
    .number({ error: 'Amount must be a number' })
    .positive('Amount must be greater than 0')
    .max(10_000_000, 'Amount is too large'),
  email: z.string().trim().toLowerCase().email('Enter a valid email').optional(),
});

export const paymentAccountSchema = z.object({
  _id: objectIdString('account id').optional(),
  type: z.enum(PAYMENT_ACCOUNT_TYPES, { error: 'Select a valid account type' }),
  label: trimmed('Account label', 80),
  bankOrProvider: trimmed('Bank or provider', 80),
  accountNumber: trimmed('Account / Paybill / Till number', 60),
  accountName: optionalTrimmed(100),
  branch: optionalTrimmed(80),
  referenceFormat: optionalTrimmed(160),
  isActive: z.boolean().default(true),
});

export const updateFinanceSettingsSchema = z
  .object({
    onlinePaymentsEnabled: z.boolean().optional(),
    paymentAccounts: z.array(paymentAccountSchema).max(20, 'Maximum of 20 payment accounts allowed'),
    confirmationContact: z.object({
      officeName: z
        .string()
        .trim()
        .max(100, 'Office name is too long')
        .optional()
        .transform((v) => v || 'Accounts / Bursar Office'),
      phone: optionalPhone,
      whatsapp: optionalWhatsapp,
      email: z
        .string()
        .trim()
        .toLowerCase()
        .optional()
        .refine((v) => !v || z.string().email().safeParse(v).success, 'Enter a valid email address')
        .transform((v) => (v ? v : undefined)),
      officeHours: optionalTrimmed(120),
      instructions: optionalTrimmed(600),
    }),
  })
  .superRefine((v, ctx) => {
    const seen = new Set<string>();
    for (let i = 0; i < v.paymentAccounts.length; i++) {
      const acc = v.paymentAccounts[i];
      const key = `${acc.type}:${acc.accountNumber.trim().toLowerCase()}`;
      if (seen.has(key)) {
        ctx.addIssue({
          code: 'custom',
          path: ['paymentAccounts', i, 'accountNumber'],
          message: `Duplicate payment account (${acc.accountNumber})`,
        });
      }
      seen.add(key);
    }
  });

export const createExtraFeeSchema = z
  .object({
    title: z
      .string({ error: 'Fee title is required' })
      .trim()
      .min(2, 'Fee title must be at least 2 characters')
      .max(120, 'Fee title is too long'),
    description: optionalTrimmed(400),
    amount: z.coerce
      .number({ error: 'Amount must be a number' })
      .positive('Amount must be greater than 0')
      .max(10_000_000, 'Amount is too large'),
    dueDate: optionalDate,
    isOptional: z.boolean().default(false),
    allowDuplicate: z.boolean().default(false),
    academicYearId: objectIdString('academic year').optional(),
    termName: z.enum(TERM_NAMES, { error: 'Select a valid term' }),
    targetType: z.enum(EXTRA_FEE_TARGETS, { error: 'Select who should be billed' }),
    targetLevel: z.enum(CURRICULUM_LEVELS).optional(),
    targetGradeIds: z.array(objectIdString('grade')).optional(),
    targetStreamIds: z.array(objectIdString('stream')).optional(),
    targetStudentIds: z.array(objectIdString('student')).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.targetType === 'LEVEL' && !v.targetLevel) {
      ctx.addIssue({ code: 'custom', path: ['targetLevel'], message: 'Select a CBE level' });
    }
    if (v.targetType === 'GRADE' && (!v.targetGradeIds || v.targetGradeIds.length === 0)) {
      ctx.addIssue({ code: 'custom', path: ['targetGradeIds'], message: 'Select at least one grade' });
    }
    if (v.targetType === 'STREAM' && (!v.targetStreamIds || v.targetStreamIds.length === 0)) {
      ctx.addIssue({ code: 'custom', path: ['targetStreamIds'], message: 'Select at least one stream' });
    }
    if (v.targetType === 'STUDENTS' && (!v.targetStudentIds || v.targetStudentIds.length === 0)) {
      ctx.addIssue({ code: 'custom', path: ['targetStudentIds'], message: 'Select at least one learner' });
    }
  });
