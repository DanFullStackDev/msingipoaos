import { Request, Response } from 'express';
import { z } from 'zod';
import { GRADE_CATALOG, SCHOOL_LEVEL_TO_CURRICULUM_LEVELS } from '../constants';
import { Grade } from '../models/Grade';
import { School } from '../models/School';
import { Stream } from '../models/Stream';
import { User } from '../models/User';
import { AppError, asyncHandler } from '../utils/http';
import { getSchoolId, toObjectId } from '../utils/tenant';
import { createGradeSchema, createStreamSchema, updateStreamSchema } from '../validators/academics.validators';

// ----------------------------------------------------------------------- Grades

export const listGrades = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const grades = await Grade.find({ schoolId }).sort({ order: 1 }).lean();
  res.json({ success: true, data: { grades } });
});

export const getGrade = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const grade = await Grade.findOne({ _id: toObjectId(req.params.id), schoolId }).lean();
  if (!grade) throw new AppError(404, 'Grade not found');
  res.json({ success: true, data: { grade } });
});

/** Add a single CBE grade. `order` and `level` are derived from the name, never trusted from the client. */
export const createGrade = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const { name } = req.body as z.infer<typeof createGradeSchema>;
  const def = GRADE_CATALOG.find((g) => g.name === name)!;

  const school = await School.findById(schoolId).select('levelsOffered').lean();
  if (!school) throw new AppError(403, 'School not found');
  const allowed = school.levelsOffered.flatMap((l) => SCHOOL_LEVEL_TO_CURRICULUM_LEVELS[l]);
  if (!allowed.includes(def.level)) {
    throw new AppError(400, `Your school does not offer the ${def.level.replace('_', ' ').toLowerCase()} level`);
  }

  const grade = await Grade.create({ schoolId, name: def.name, order: def.order, level: def.level }).catch((err) => {
    if (err?.code === 11000) throw new AppError(409, `${name} already exists`);
    throw err;
  });
  res.status(201).json({ success: true, message: 'Grade added', data: { grade: grade.toJSON() } });
});

export const deleteGrade = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const grade = await Grade.findOne({ _id: toObjectId(req.params.id), schoolId });
  if (!grade) throw new AppError(404, 'Grade not found');
  if (await Stream.exists({ schoolId, gradeId: grade._id })) {
    throw new AppError(409, 'Remove this grade’s streams before deleting it');
  }
  await grade.deleteOne();
  res.json({ success: true, message: 'Grade deleted' });
});

// ---------------------------------------------------------------------- Streams

const TEACHER_ROLES = ['CLASS_TEACHER', 'SUBJECT_TEACHER'] as const;

/** Teachers of THIS school that can be assigned as a stream's class teacher. */
export const listTeachers = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const teachers = await User.find({ schoolId, role: { $in: TEACHER_ROLES }, isActive: true })
    .select('firstName lastName role')
    .sort({ firstName: 1, lastName: 1 })
    .lean();
  res.json({ success: true, data: { teachers } });
});

async function assertTeacherInSchool(teacherId: string, schoolId: ReturnType<typeof getSchoolId>) {
  const teacher = await User.exists({
    _id: toObjectId(teacherId, 'class teacher'),
    schoolId,
    role: { $in: TEACHER_ROLES },
    isActive: true,
  });
  if (!teacher) throw new AppError(400, 'Class teacher must be an active teacher at this school');
}

const streamView = (s: {
  _id: unknown;
  gradeId: unknown;
  name: string;
  capacity: number;
  classTeacherId?: unknown;
}) => {
  const t = s.classTeacherId as { _id: unknown; firstName: string; lastName: string } | null | undefined;
  return {
    _id: s._id,
    gradeId: s.gradeId,
    name: s.name,
    capacity: s.capacity,
    classTeacher: t && typeof t === 'object' && 'firstName' in t ? { _id: t._id, firstName: t.firstName, lastName: t.lastName } : null,
  };
};

export const listStreams = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const filter: Record<string, unknown> = { schoolId };
  if (typeof req.query.gradeId === 'string') filter.gradeId = toObjectId(req.query.gradeId, 'grade');

  const streams = await Stream.find(filter)
    .populate('classTeacherId', 'firstName lastName')
    .sort({ name: 1 })
    .collation({ locale: 'en', strength: 2 })
    .lean();
  res.json({ success: true, data: { streams: streams.map(streamView) } });
});

export const createStream = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof createStreamSchema>;

  const grade = await Grade.exists({ _id: toObjectId(input.gradeId, 'grade'), schoolId });
  if (!grade) throw new AppError(404, 'Grade not found');
  if (input.classTeacherId) await assertTeacherInSchool(input.classTeacherId, schoolId);

  const created = await Stream.create({
    schoolId,
    gradeId: grade._id,
    name: input.name,
    capacity: input.capacity,
    classTeacherId: input.classTeacherId ?? null,
  }).catch((err) => {
    if (err?.code === 11000) throw new AppError(409, `A stream named "${input.name}" already exists in this grade`);
    throw err;
  });

  const stream = await Stream.findOne({ _id: created._id, schoolId })
    .populate('classTeacherId', 'firstName lastName')
    .lean();
  res.status(201).json({ success: true, message: 'Stream created', data: { stream: streamView(stream!) } });
});

export const updateStream = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof updateStreamSchema>;

  const stream = await Stream.findOne({ _id: toObjectId(req.params.id), schoolId });
  if (!stream) throw new AppError(404, 'Stream not found');

  if (input.classTeacherId) await assertTeacherInSchool(input.classTeacherId, schoolId);
  if (input.name !== undefined) stream.name = input.name;
  if (input.capacity !== undefined) stream.capacity = input.capacity;
  if (input.classTeacherId !== undefined) {
    stream.classTeacherId = input.classTeacherId ? toObjectId(input.classTeacherId) : null;
  }

  await stream.save().catch((err) => {
    if (err?.code === 11000) throw new AppError(409, `A stream named "${stream.name}" already exists in this grade`);
    throw err;
  });

  const populated = await Stream.findOne({ _id: stream._id, schoolId })
    .populate('classTeacherId', 'firstName lastName')
    .lean();
  res.json({ success: true, message: 'Stream updated', data: { stream: streamView(populated!) } });
});

export const deleteStream = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const result = await Stream.deleteOne({ _id: toObjectId(req.params.id), schoolId });
  if (result.deletedCount === 0) throw new AppError(404, 'Stream not found');
  res.json({ success: true, message: 'Stream deleted' });
});
