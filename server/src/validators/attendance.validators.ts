import { z } from 'zod';
import { ATTENDANCE_SESSIONS, ATTENDANCE_STATUSES, TERM_NAMES } from '../constants';

export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export function isRealCalendarDate(dateStr: string): boolean {
  if (!DATE_REGEX.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

const objectIdString = (label: string) =>
  z.string({ error: `${label} is required` }).regex(/^[a-fA-F0-9]{24}$/, `Invalid ${label}`);

const nullableTrimmed = (max = 200) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .optional()
    .transform((v) => (v === undefined ? undefined : v ? v : null));

export const bulkUpsertAttendanceSchema = z
  .object({
    academicYearId: objectIdString('academic year').optional(),
    termName: z.enum(TERM_NAMES).optional(),
    streamId: objectIdString('stream'),
    date: z
      .string({ error: 'Date is required' })
      .regex(DATE_REGEX, 'Date must be YYYY-MM-DD')
      .refine(isRealCalendarDate, 'Date is not a valid calendar date'),
    session: z.enum(ATTENDANCE_SESSIONS).default('DAILY'),
    learningAreaId: objectIdString('learning area').nullable().optional(),
    records: z
      .array(
        z.object({
          studentId: objectIdString('student'),
          status: z.enum(ATTENDANCE_STATUSES, { error: 'Invalid attendance status' }),
          remark: nullableTrimmed(200),
        }),
      )
      .min(1, 'Provide at least one attendance record')
      .max(200, 'Too many records in one request')
      .transform((records) => {
        const deduped = new Map<string, (typeof records)[number]>();
        for (const r of records) deduped.set(r.studentId, r);
        return [...deduped.values()];
      }),
  })
  .superRefine((v, ctx) => {
    if (v.session === 'LESSON' && !v.learningAreaId) {
      ctx.addIssue({
        code: 'custom',
        path: ['learningAreaId'],
        message: 'Learning area is required for lesson attendance',
      });
    }
  });
