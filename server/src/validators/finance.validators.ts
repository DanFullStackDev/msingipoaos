import { z } from 'zod';
import {
  CURRICULUM_LEVELS,
  FEE_BOARDING_SCOPES,
  MANUAL_PAYMENT_METHODS,
  TERM_NAMES,
} from '../constants';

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
    includeOptionalItems: z.boolean().default(false),
    dueDate: z.coerce.date({ error: 'Due date must be a valid date' }).optional(),
  })
  .superRefine((v, ctx) => {
    if (!v.level && !v.gradeId) {
      ctx.addIssue({ code: 'custom', message: 'Select a level or a specific grade' });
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
    .max(100, 'Reference code is too long'),
  paidAt: z.coerce.date({ error: 'Payment date must be a valid date' }).optional(),
  notes: z
    .string()
    .trim()
    .max(500, 'Notes are too long')
    .optional()
    .transform((v) => (v ? v : undefined)),
});

export const paystackInitSchema = z.object({
  invoiceId: objectIdString('invoice'),
  amount: z.coerce
    .number({ error: 'Amount must be a number' })
    .positive('Amount must be greater than 0')
    .max(10_000_000, 'Amount is too large'),
  email: z.string().trim().toLowerCase().email('Enter a valid email').optional(),
});
