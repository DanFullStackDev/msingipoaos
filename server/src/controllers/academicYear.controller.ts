import { Request, Response } from 'express';
import mongoose, { Types } from 'mongoose';
import { z } from 'zod';
import { AcademicYear } from '../models/AcademicYear';
import { Assessment } from '../models/Assessment';
import { Attendance } from '../models/Attendance';
import { FeeStructure } from '../models/FeeStructure';
import { Invoice } from '../models/Invoice';
import { PortfolioItem } from '../models/PortfolioItem';
import { TeacherAssignment } from '../models/TeacherAssignment';
import { TermReport } from '../models/TermReport';
import { AppError, asyncHandler } from '../utils/http';
import { getSchoolId, toObjectId } from '../utils/tenant';
import { activateYearSchema, createYearSchema, updateYearSchema } from '../validators/academics.validators';

const sortTerms = <T extends { name: string }>(terms: T[]) =>
  [...terms].sort((a, b) => a.name.localeCompare(b.name));

const todayIsoEAT = () => new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
const toIsoDateEAT = (d: Date) => new Date(d.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);

function formatBlockingCounts(counts: Array<[string, number]>): string {
  return counts
    .filter(([, n]) => n > 0)
    .map(([label, n]) => `${n} ${label}${n === 1 ? '' : 's'}`)
    .join(', ');
}

function termSpanIso(terms: Array<{ startDate: Date; endDate: Date }>): [string, string] {
  const starts = terms.map((t) => toIsoDateEAT(new Date(t.startDate))).sort();
  const ends = terms.map((t) => toIsoDateEAT(new Date(t.endDate))).sort();
  return [starts[0], ends[ends.length - 1]];
}

async function assertNoActiveYearOverlap(
  schoolId: Types.ObjectId,
  incomingTerms: Array<{ name: string; startDate: Date; endDate: Date }>,
  excludeYearId?: Types.ObjectId,
) {
  const others = await AcademicYear.find({
    schoolId,
    status: 'ACTIVE',
    ...(excludeYearId ? { _id: { $ne: excludeYearId } } : {}),
  })
    .select('name terms')
    .lean();

  for (const other of others) {
    const overlapping = incomingTerms.some((inTerm) => {
      const inStart = toIsoDateEAT(new Date(inTerm.startDate));
      const inEnd = toIsoDateEAT(new Date(inTerm.endDate));
      return other.terms.some((oTerm) => {
        const oStart = toIsoDateEAT(new Date(oTerm.startDate));
        const oEnd = toIsoDateEAT(new Date(oTerm.endDate));
        return oStart <= inEnd && inStart <= oEnd;
      });
    });

    if (overlapping) {
      const [otherStart, otherEnd] = termSpanIso(other.terms);
      throw new AppError(
        409,
        `Term dates overlap with active academic year "${other.name}" (${otherStart} to ${otherEnd}). Adjust the dates or archive "${other.name}" first.`,
      );
    }
  }
}

export const listYears = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const years = await AcademicYear.find({ schoolId }).sort({ name: -1 }).lean();
  res.json({ success: true, data: { years } });
});

/** The school's active academic year + active term (used by the navbar). */
export const getCurrent = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const year = await AcademicYear.findOne({ schoolId, isCurrent: true }).lean();
  const term = year?.terms.find((t) => t.isCurrent) ?? null;
  res.json({
    success: true,
    data: { year: year ? { _id: year._id, name: year.name } : null, term },
  });
});

export const getYear = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const year = await AcademicYear.findOne({ _id: toObjectId(req.params.id), schoolId }).lean();
  if (!year) throw new AppError(404, 'Academic year not found');
  res.json({ success: true, data: { year } });
});

export const createYear = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof createYearSchema>;

  await assertNoActiveYearOverlap(schoolId, input.terms);

  if (input.setAsActive) {
    const today = todayIsoEAT();
    const chosen =
      sortTerms(input.terms).find(
        (t) => toIsoDateEAT(new Date(t.startDate)) <= today && today <= toIsoDateEAT(new Date(t.endDate)),
      )?.name ?? 'Term 1';

    const session = await mongoose.startSession();
    try {
      let created!: InstanceType<typeof AcademicYear>;
      await session.withTransaction(async () => {
        await AcademicYear.updateMany(
          { schoolId, isCurrent: true },
          { $set: { isCurrent: false, 'terms.$[].isCurrent': false } },
          { session },
        );
        const [doc] = await AcademicYear.create(
          [
            {
              schoolId,
              name: input.name,
              isCurrent: true,
              status: 'ACTIVE',
              terms: input.terms.map((t) => ({ ...t, isCurrent: t.name === chosen })),
            },
          ],
          { session },
        );
        created = doc;
      });
      res.status(201).json({
        success: true,
        message: `Academic year "${created.name}" created and set active (${chosen})`,
        data: { year: created.toJSON() },
      });
      return;
    } catch (err) {
      if ((err as { code?: number })?.code === 11000) {
        throw new AppError(409, `An academic year named "${input.name}" already exists`);
      }
      throw err;
    } finally {
      await session.endSession();
    }
  }

  const year = await AcademicYear.create({
    schoolId,
    name: input.name,
    isCurrent: false,
    status: 'ACTIVE',
    terms: input.terms.map((t) => ({ ...t, isCurrent: false })),
  }).catch((err) => {
    if (err?.code === 11000) throw new AppError(409, `An academic year named "${input.name}" already exists`);
    throw err;
  });

  res.status(201).json({ success: true, message: 'Academic year created', data: { year: year.toJSON() } });
});

export const updateYear = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof updateYearSchema>;

  const year = await AcademicYear.findOne({ _id: toObjectId(req.params.id), schoolId });
  if (!year) throw new AppError(404, 'Academic year not found');

  if (input.status === 'ARCHIVED' && year.isCurrent) {
    throw new AppError(409, 'Activate another academic year before archiving this one');
  }

  const nextStatus = input.status ?? year.status;
  const nextTerms = input.terms ?? year.terms;
  const needsOverlapCheck =
    nextStatus === 'ACTIVE' &&
    (input.terms !== undefined || (input.status === 'ACTIVE' && year.status === 'ARCHIVED'));
  if (needsOverlapCheck) {
    await assertNoActiveYearOverlap(schoolId, nextTerms, year._id);
  }

  if (input.name !== undefined) year.name = input.name;

  if (input.terms) {
    const currentTerm = year.terms.find((t) => t.isCurrent)?.name;
    year.set(
      'terms',
      input.terms.map((t) => ({ ...t, isCurrent: year.isCurrent && t.name === currentTerm })),
    );
  }

  if (input.status === 'ARCHIVED') {
    year.status = 'ARCHIVED';
    year.isCurrent = false;
    year.terms.forEach((t) => {
      t.isCurrent = false;
    });
  } else if (input.status === 'ACTIVE') {
    year.status = 'ACTIVE';
  }

  await year.save().catch((err) => {
    if (err?.code === 11000) throw new AppError(409, `An academic year named "${year.name}" already exists`);
    throw err;
  });

  res.json({ success: true, message: 'Academic year updated', data: { year: year.toJSON() } });
});

export const deleteYear = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const year = await AcademicYear.findOne({ _id: toObjectId(req.params.id), schoolId });
  if (!year) throw new AppError(404, 'Academic year not found');
  if (year.isCurrent) {
    throw new AppError(409, 'Cannot delete the active academic year. Activate another year first.');
  }

  const filter = { schoolId, academicYearId: year._id };
  const [feeStructures, invoices, assessments, termReports, portfolios, attendance, assignments] =
    await Promise.all([
      FeeStructure.countDocuments(filter),
      Invoice.countDocuments(filter),
      Assessment.countDocuments(filter),
      TermReport.countDocuments(filter),
      PortfolioItem.countDocuments(filter),
      Attendance.countDocuments(filter),
      TeacherAssignment.countDocuments(filter),
    ]);

  const blocking = formatBlockingCounts([
    ['fee structure', feeStructures],
    ['invoice', invoices],
    ['assessment', assessments],
    ['report card', termReports],
    ['portfolio item', portfolios],
    ['attendance record', attendance],
    ['teacher assignment', assignments],
  ]);

  if (blocking) {
    throw new AppError(
      409,
      `Cannot delete academic year "${year.name}" because it has linked records (${blocking}). Archive it instead.`,
    );
  }

  await year.deleteOne();
  res.json({ success: true, message: 'Academic year deleted' });
});

/**
 * Make this the school's ONE active year, and set its active term.
 * Any previously-active year (and its active term) is cleared in the same transaction.
 * Body: { termName? } — defaults to the term already active, else the term containing today (EAT), else Term 1.
 */
export const activateYear = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const id = toObjectId(req.params.id);
  const { termName } = req.body as z.infer<typeof activateYearSchema>;

  const session = await mongoose.startSession();
  try {
    let result!: InstanceType<typeof AcademicYear>;
    await session.withTransaction(async () => {
      const year = await AcademicYear.findOne({ _id: id, schoolId }).session(session);
      if (!year) throw new AppError(404, 'Academic year not found');
      if (year.status === 'ARCHIVED') throw new AppError(409, 'Archived years cannot be activated. Restore it first.');

      await AcademicYear.updateMany(
        { schoolId, _id: { $ne: year._id }, isCurrent: true },
        { $set: { isCurrent: false, 'terms.$[].isCurrent': false } },
        { session },
      );

      const today = todayIsoEAT();
      const chosen =
        termName ??
        year.terms.find((t) => t.isCurrent)?.name ??
        sortTerms(year.terms).find(
          (t) => toIsoDateEAT(new Date(t.startDate)) <= today && today <= toIsoDateEAT(new Date(t.endDate)),
        )?.name ??
        'Term 1';

      year.isCurrent = true;
      year.terms.forEach((t) => {
        t.isCurrent = t.name === chosen;
      });
      await year.save({ session });
      result = year;
    });

    res.json({ success: true, message: 'Active year and term updated', data: { year: result.toJSON() } });
  } finally {
    await session.endSession();
  }
});
