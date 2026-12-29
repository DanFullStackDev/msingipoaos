import { Request, Response } from 'express';
import { Types } from 'mongoose';
import { z } from 'zod';
import { GRADE_CATALOG, SCHOOL_LEVEL_TO_CURRICULUM_LEVELS } from '../constants';
import { Assessment } from '../models/Assessment';
import { Attendance } from '../models/Attendance';
import { FeeStructure } from '../models/FeeStructure';
import { Grade } from '../models/Grade';
import { School } from '../models/School';
import { Stream } from '../models/Stream';
import { Student } from '../models/Student';
import { TeacherAssignment } from '../models/TeacherAssignment';
import { User } from '../models/User';
import { AppError, asyncHandler } from '../utils/http';
import { getSchoolId, toObjectId } from '../utils/tenant';
import {
  bulkCreateStreamsSchema,
  createGradeSchema,
  createStreamSchema,
  updateStreamSchema,
} from '../validators/academics.validators';

function formatBlockingCounts(counts: Array<[string, number]>): string {
  return counts
    .filter(([, n]) => n > 0)
    .map(([label, n]) => `${n} ${label}${n === 1 ? '' : 's'}`)
    .join(', ');
}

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

  const [streams, students, feeStructures, assessments, attendance, assignments] = await Promise.all([
    Stream.countDocuments({ schoolId, gradeId: grade._id }),
    Student.countDocuments({ schoolId, currentGradeId: grade._id }),
    FeeStructure.countDocuments({ schoolId, gradeId: grade._id }),
    Assessment.countDocuments({ schoolId, gradeId: grade._id }),
    Attendance.countDocuments({ schoolId, gradeId: grade._id }),
    TeacherAssignment.countDocuments({ schoolId, gradeId: grade._id }),
  ]);

  const blocking = formatBlockingCounts([
    ['stream', streams],
    ['student', students],
    ['fee structure', feeStructures],
    ['assessment', assessments],
    ['attendance record', attendance],
    ['teacher assignment', assignments],
  ]);

  if (blocking) {
    throw new AppError(409, `Cannot delete ${grade.name} because it has linked records (${blocking}).`);
  }

  await grade.deleteOne();
  res.json({ success: true, message: 'Grade deleted' });
});

// ---------------------------------------------------------------------- Streams

const TEACHER_ROLES = ['CLASS_TEACHER', 'SUBJECT_TEACHER'] as const;

/** Teachers of THIS school that can be assigned as a stream's class teacher (homeroom tutor). */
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

const streamView = (
  s: {
    _id: unknown;
    gradeId: unknown;
    name: string;
    capacity: number;
    classTeacherId?: unknown;
  },
  activeStudentCount = 0,
) => {
  const t = s.classTeacherId as
    | { _id: unknown; firstName: string; lastName: string; role?: string; isActive?: boolean }
    | null
    | undefined;
  return {
    _id: s._id,
    gradeId: s.gradeId,
    name: s.name,
    capacity: s.capacity,
    activeStudentCount,
    classTeacher:
      t && typeof t === 'object' && 'firstName' in t
        ? {
            _id: t._id,
            firstName: t.firstName,
            lastName: t.lastName,
            ...(t.role ? { role: t.role } : {}),
            isActive: t.isActive !== false,
          }
        : null,
  };
};

export const listStreams = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const filter: Record<string, unknown> = { schoolId };
  if (typeof req.query.gradeId === 'string' && req.query.gradeId.trim() !== '') {
    filter.gradeId = toObjectId(req.query.gradeId, 'grade');
  }

  const [streams, occupancyAgg] = await Promise.all([
    Stream.find(filter)
      .populate('classTeacherId', 'firstName lastName role isActive')
      .sort({ name: 1 })
      .collation({ locale: 'en', strength: 2 })
      .lean(),
    Student.aggregate<{ _id: Types.ObjectId; count: number }>([
      { $match: { schoolId, status: 'ACTIVE' } },
      { $group: { _id: '$currentStreamId', count: { $sum: 1 } } },
    ]),
  ]);

  const countMap = new Map(occupancyAgg.map((r) => [String(r._id), r.count]));
  res.json({
    success: true,
    data: {
      streams: streams.map((s) => streamView(s, countMap.get(String(s._id)) ?? 0)),
    },
  });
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
    .populate('classTeacherId', 'firstName lastName role isActive')
    .lean();
  res.status(201).json({ success: true, message: 'Stream created', data: { stream: streamView(stream!, 0) } });
});

export const bulkCreateStreams = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof bulkCreateStreamsSchema>;

  const gradeFilter: Record<string, unknown> = { schoolId };
  if (input.gradeIds && input.gradeIds.length > 0) {
    gradeFilter._id = { $in: input.gradeIds.map((id) => toObjectId(id, 'grade')) };
  }

  const grades = await Grade.find(gradeFilter).select('_id name').lean();
  if (input.gradeIds && grades.length !== input.gradeIds.length) {
    throw new AppError(404, 'One or more selected grades were not found');
  }
  if (grades.length === 0) {
    throw new AppError(400, 'Set up grades before bulk-creating streams');
  }

  const ops = grades.flatMap((grade) =>
    input.streamNames.map((streamName) => ({
      updateOne: {
        filter: { schoolId, gradeId: grade._id, name: streamName },
        update: {
          $setOnInsert: {
            schoolId,
            gradeId: grade._id,
            name: streamName,
            capacity: input.capacity,
            classTeacherId: null,
          },
        },
        collation: { locale: 'en', strength: 2 },
        upsert: true,
      },
    })),
  );

  const result = await Stream.bulkWrite(ops, { ordered: false });
  const created = result.upsertedCount;
  const skipped = ops.length - created;

  res.status(created > 0 ? 201 : 200).json({
    success: true,
    message:
      created > 0
        ? `Created ${created} stream${created === 1 ? '' : 's'}${skipped ? ` (${skipped} already existed)` : ''}`
        : 'All selected streams already exist — nothing new to add',
    data: { created, skipped },
  });
});

export const updateStream = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof updateStreamSchema>;

  const stream = await Stream.findOne({ _id: toObjectId(req.params.id), schoolId });
  if (!stream) throw new AppError(404, 'Stream not found');

  const activeCount = await Student.countDocuments({
    schoolId,
    currentStreamId: stream._id,
    status: 'ACTIVE',
  });
  if (input.capacity !== undefined && input.capacity < activeCount) {
    throw new AppError(
      409,
      `Capacity cannot be lower than the ${activeCount} active learner${activeCount === 1 ? '' : 's'} currently in this stream`,
    );
  }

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
    .populate('classTeacherId', 'firstName lastName role isActive')
    .lean();
  res.json({
    success: true,
    message: 'Stream updated',
    data: { stream: streamView(populated!, activeCount) },
  });
});

export const deleteStream = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const stream = await Stream.findOne({ _id: toObjectId(req.params.id), schoolId }).select('_id name').lean();
  if (!stream) throw new AppError(404, 'Stream not found');

  const [students, assignments, attendance, assessments] = await Promise.all([
    Student.countDocuments({ schoolId, currentStreamId: stream._id }),
    TeacherAssignment.countDocuments({ schoolId, streamId: stream._id }),
    Attendance.countDocuments({ schoolId, streamId: stream._id }),
    Assessment.countDocuments({ schoolId, streamId: stream._id }),
  ]);

  const blocking = formatBlockingCounts([
    ['student', students],
    ['teacher assignment', assignments],
    ['attendance record', attendance],
    ['assessment', assessments],
  ]);

  if (blocking) {
    throw new AppError(
      409,
      `Cannot delete stream "${stream.name}" because it has linked records (${blocking}).`,
    );
  }

  await Stream.deleteOne({ _id: stream._id, schoolId });
  res.json({ success: true, message: 'Stream deleted' });
});
