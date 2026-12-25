import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { AcademicYear } from '../models/AcademicYear';
import { AppError, asyncHandler } from '../utils/http';
import { getSchoolId, toObjectId } from '../utils/tenant';
import { activateYearSchema, createYearSchema, updateYearSchema } from '../validators/academics.validators';

const sortTerms = <T extends { name: string }>(terms: T[]) =>
  [...terms].sort((a, b) => a.name.localeCompare(b.name));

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

  if (input.name !== undefined) year.name = input.name;

  if (input.terms) {
    const currentTerm = year.terms.find((t) => t.isCurrent)?.name;
    year.set(
      'terms',
      input.terms.map((t) => ({ ...t, isCurrent: year.isCurrent && t.name === currentTerm })),
    );
  }

  if (input.status === 'ARCHIVED') {
    // An archived year can never be the active one.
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
  await year.deleteOne();
  res.json({ success: true, message: 'Academic year deleted' });
});

/**
 * Make this the school's ONE active year, and set its active term.
 * Any previously-active year (and its active term) is cleared in the same transaction.
 * Body: { termName? } — defaults to the term already active, else the term containing today, else Term 1.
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

      const now = new Date();
      const chosen =
        termName ??
        year.terms.find((t) => t.isCurrent)?.name ??
        sortTerms(year.terms).find((t) => t.startDate <= now && now <= t.endDate)?.name ??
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
