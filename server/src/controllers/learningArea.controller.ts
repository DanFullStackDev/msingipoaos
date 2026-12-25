import { Request, Response } from 'express';
import { z } from 'zod';
import { LearningArea } from '../models/LearningArea';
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

export const listLearningAreas = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const { level } = levelQuerySchema.parse({ level: req.query.level });
  const learningAreas = await LearningArea.find({ schoolId, ...(level ? { level } : {}) })
    .sort({ level: 1, name: 1 })
    .collation({ locale: 'en', strength: 2 })
    .lean();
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
  const result = await LearningArea.deleteOne({ _id: toObjectId(req.params.id), schoolId });
  if (result.deletedCount === 0) throw new AppError(404, 'Learning area not found');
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
  const strandId = toObjectId(req.params.strandId, 'strand id');
  const input = req.body as z.infer<typeof strandSchema>;

  const doc = await LearningArea.findOne({ _id: toObjectId(req.params.id), schoolId });
  if (!doc) throw new AppError(404, 'Learning area not found');
  const strand = doc.strands.id(strandId);
  if (!strand) throw new AppError(404, 'Strand not found');

  const clash = doc.strands.some(
    (s) => !s._id.equals(strandId) && s.name.toLowerCase() === input.name.toLowerCase(),
  );
  if (clash) throw new AppError(409, `Strand "${input.name}" already exists in ${doc.name}`);

  strand.name = input.name;
  strand.subStrands = input.subStrands;
  await doc.save();
  res.json({ success: true, message: 'Strand updated', data: { learningArea: doc.toJSON() } });
});

export const deleteStrand = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const strandId = toObjectId(req.params.strandId, 'strand id');

  const doc = await LearningArea.findOne({ _id: toObjectId(req.params.id), schoolId });
  if (!doc) throw new AppError(404, 'Learning area not found');
  const strand = doc.strands.id(strandId);
  if (!strand) throw new AppError(404, 'Strand not found');

  strand.deleteOne();
  await doc.save();
  res.json({ success: true, message: 'Strand deleted', data: { learningArea: doc.toJSON() } });
});
