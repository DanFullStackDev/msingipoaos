import { Request, Response } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { SCHOOL_LEVEL_TO_CURRICULUM_LEVELS } from '../constants';
import { getStarterStrands, mergeMissingStrands } from '../constants/cbeStrands';
import { Assessment } from '../models/Assessment';
import { Attendance } from '../models/Attendance';
import { LearningArea } from '../models/LearningArea';
import { PortfolioItem } from '../models/PortfolioItem';
import { School } from '../models/School';
import { TeacherAssignment } from '../models/TeacherAssignment';
import { AppError, asyncHandler } from '../utils/http';
import { getSchoolId, toObjectId } from '../utils/tenant';
import {
  createLearningAreaSchema,
  levelQuerySchema,
  strandSchema,
  updateLearningAreaSchema,
} from '../validators/academics.validators';

const dupMessage = (err: unknown) => {
  if ((err as { code?: number })?.code === 11000) {
    throw new AppError(409, 'A learning area with this name or code already exists at this level');
  }
  throw err;
};

function formatBlockingCounts(counts: Array<[string, number]>): string {
  return counts
    .filter(([, n]) => n > 0)
    .map(([label, n]) => `${n} ${label}${n === 1 ? '' : 's'}`)
    .join(', ');
}

export const listLearningAreas = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const { level } = levelQuerySchema.parse({ level: req.query.level });
  const includeStrands = req.query.includeStrands !== 'false';
  const query = LearningArea.find({ schoolId, ...(level ? { level } : {}) })
    .sort({ level: 1, name: 1 })
    .collation({ locale: 'en', strength: 2 });
  if (!includeStrands) {
    query.select('-strands');
  }
  const learningAreas = await query.lean();
  res.json({ success: true, data: { learningAreas } });
});

export const getLearningArea = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const learningArea = await LearningArea.findOne({ _id: toObjectId(req.params.id), schoolId }).lean();
  if (!learningArea) throw new AppError(404, 'Learning area not found');
  res.json({ success: true, data: { learningArea } });
});

export const createLearningArea = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof createLearningAreaSchema>;

  const school = await School.findById(schoolId).select('levelsOffered').lean();
  if (!school) throw new AppError(403, 'School not found');
  const allowedLevels = school.levelsOffered.flatMap((l) => SCHOOL_LEVEL_TO_CURRICULUM_LEVELS[l]);
  if (!allowedLevels.includes(input.level)) {
    throw new AppError(400, `Your school does not offer the ${input.level.replace('_', ' ').toLowerCase()} level`);
  }

  const doc = await LearningArea.create({ ...input, schoolId }).catch(dupMessage);
  res.status(201).json({ success: true, message: 'Learning area created', data: { learningArea: doc.toJSON() } });
});

export const updateLearningArea = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof updateLearningAreaSchema>;

  const doc = await LearningArea.findOne({ _id: toObjectId(req.params.id), schoolId });
  if (!doc) throw new AppError(404, 'Learning area not found');

  if (input.name !== undefined) doc.name = input.name;
  if (input.code !== undefined) doc.code = input.code;
  if (input.isCore !== undefined) doc.isCore = input.isCore;
  if (input.strands !== undefined) doc.set('strands', input.strands);

  await doc.save().catch(dupMessage);
  res.json({ success: true, message: 'Learning area updated', data: { learningArea: doc.toJSON() } });
});

export const deleteLearningArea = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const doc = await LearningArea.findOne({ _id: toObjectId(req.params.id), schoolId }).select('_id name').lean();
  if (!doc) throw new AppError(404, 'Learning area not found');

  const [assignments, assessments, portfolios, lessonAttendance] = await Promise.all([
    TeacherAssignment.countDocuments({ schoolId, learningAreaId: doc._id }),
    Assessment.countDocuments({ schoolId, learningAreaId: doc._id }),
    PortfolioItem.countDocuments({ schoolId, learningAreaId: doc._id }),
    Attendance.countDocuments({ schoolId, session: 'LESSON', learningAreaId: doc._id }),
  ]);

  const blocking = formatBlockingCounts([
    ['teacher assignment', assignments],
    ['assessment', assessments],
    ['portfolio item', portfolios],
    ['lesson attendance record', lessonAttendance],
  ]);

  if (blocking) {
    throw new AppError(
      409,
      `Cannot delete learning area "${doc.name}" because it has linked records (${blocking}).`,
    );
  }

  await LearningArea.deleteOne({ _id: doc._id, schoolId });
  res.json({ success: true, message: 'Learning area deleted' });
});

// --------------------------------------------------------------------- Strands

const strandNameTaken = (names: string[], candidate: string) =>
  names.some((n) => n.toLowerCase() === candidate.toLowerCase());

export const addStrand = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof strandSchema>;

  const doc = await LearningArea.findOne({ _id: toObjectId(req.params.id), schoolId });
  if (!doc) throw new AppError(404, 'Learning area not found');
  if (strandNameTaken(doc.strands.map((s) => s.name), input.name)) {
    throw new AppError(409, `Strand "${input.name}" already exists in ${doc.name}`);
  }

  doc.strands.push({ name: input.name, subStrands: input.subStrands });
  await doc.save();
  res.status(201).json({ success: true, message: 'Strand added', data: { learningArea: doc.toJSON() } });
});

export const updateStrand = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const learningAreaId = toObjectId(req.params.id);
  const strandId = toObjectId(req.params.strandId, 'strand id');
  const input = req.body as z.infer<typeof strandSchema>;

  const docCheck = await LearningArea.findOne({ _id: learningAreaId, schoolId });
  if (!docCheck) throw new AppError(404, 'Learning area not found');
  const strandCheck = docCheck.strands.id(strandId);
  if (!strandCheck) throw new AppError(404, 'Strand not found');

  const clash = docCheck.strands.some(
    (s) => !s._id.equals(strandId) && s.name.toLowerCase() === input.name.toLowerCase(),
  );
  if (clash) throw new AppError(409, `Strand "${input.name}" already exists in ${docCheck.name}`);

  const oldName = strandCheck.name;
  if (oldName === input.name) {
    strandCheck.subStrands = input.subStrands;
    await docCheck.save();
    res.json({ success: true, message: 'Strand updated', data: { learningArea: docCheck.toJSON() } });
    return;
  }

  // Cascade strand rename to Assessment and PortfolioItem atomically.
  const session = await mongoose.startSession();
  try {
    let updatedJson: ReturnType<typeof docCheck.toJSON> | null = null;
    await session.withTransaction(async () => {
      const doc = await LearningArea.findOne({ _id: learningAreaId, schoolId }).session(session);
      if (!doc) throw new AppError(404, 'Learning area not found');
      const strand = doc.strands.id(strandId);
      if (!strand) throw new AppError(404, 'Strand not found');

      strand.name = input.name;
      strand.subStrands = input.subStrands;
      await doc.save({ session });

      await Promise.all([
        Assessment.updateMany(
          { schoolId, learningAreaId: doc._id, strandName: oldName },
          { $set: { strandName: input.name } },
          { session },
        ),
        PortfolioItem.updateMany(
          { schoolId, learningAreaId: doc._id, strandName: oldName },
          { $set: { strandName: input.name } },
          { session },
        ),
      ]);

      updatedJson = doc.toJSON();
    });

    res.json({ success: true, message: 'Strand updated', data: { learningArea: updatedJson } });
  } catch (err) {
    if ((err as { code?: number })?.code === 11000) {
      throw new AppError(
        409,
        `Cannot rename strand to "${input.name}" because assessments already exist under that strand name.`,
      );
    }
    throw err;
  } finally {
    await session.endSession();
  }
});

export const deleteStrand = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const strandId = toObjectId(req.params.strandId, 'strand id');

  const doc = await LearningArea.findOne({ _id: toObjectId(req.params.id), schoolId });
  if (!doc) throw new AppError(404, 'Learning area not found');
  const strand = doc.strands.id(strandId);
  if (!strand) throw new AppError(404, 'Strand not found');

  const [assessments, portfolios] = await Promise.all([
    Assessment.countDocuments({ schoolId, learningAreaId: doc._id, strandName: strand.name }),
    PortfolioItem.countDocuments({ schoolId, learningAreaId: doc._id, strandName: strand.name }),
  ]);

  const blocking = formatBlockingCounts([
    ['assessment', assessments],
    ['portfolio item', portfolios],
  ]);
  if (blocking) {
    throw new AppError(
      409,
      `Cannot delete strand "${strand.name}" because it has linked records (${blocking}).`,
    );
  }

  strand.deleteOne();
  await doc.save();
  res.json({ success: true, message: 'Strand deleted', data: { learningArea: doc.toJSON() } });
});

export const seedLearningAreaStrands = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const doc = await LearningArea.findOne({ _id: toObjectId(req.params.id), schoolId });
  if (!doc) throw new AppError(404, 'Learning area not found');

  const starters = getStarterStrands(doc.level, doc.code, doc.name);
  if (starters.length === 0) {
    throw new AppError(404, `No official KICD starter strands catalog is available for "${doc.name}"`);
  }

  const toAdd = mergeMissingStrands(doc.strands, starters);
  if (toAdd.length > 0) {
    for (const s of toAdd) {
      doc.strands.push({ name: s.name, subStrands: s.subStrands });
    }
    await doc.save();
  }

  res.json({
    success: true,
    message:
      toAdd.length > 0
        ? `Added ${toAdd.length} KICD starter strand${toAdd.length === 1 ? '' : 's'}`
        : 'All KICD starter strands are already present',
    data: {
      learningArea: doc.toJSON(),
      added: toAdd.length,
      skipped: starters.length - toAdd.length,
    },
  });
});
