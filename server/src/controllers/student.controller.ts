import crypto from 'node:crypto';
import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { z } from 'zod';
import {
  BOARDING_STATUSES,
  BoardingStatus,
  GENDERS,
  Gender,
  STUDENT_STATUSES,
  StudentStatus,
} from '../constants';
import { Grade } from '../models/Grade';
import { Stream } from '../models/Stream';
import { Student } from '../models/Student';
import { User } from '../models/User';
import { AppError, asyncHandler } from '../utils/http';
import { getSchoolId, toObjectId } from '../utils/tenant';
import {
  admitStudentSchema,
  promoteStudentsSchema,
  updateStudentSchema,
} from '../validators/student.validators';

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const populateStudent = (q: ReturnType<typeof Student.findOne>) =>
  q
    .populate('currentGradeId', 'name order level')
    .populate('currentStreamId', 'name')
    .populate('guardians.parentUserId', 'firstName lastName email phone');

function handleStudentDupError(err: unknown): never {
  const e = err as { code?: number; keyPattern?: Record<string, unknown> };
  if (e?.code === 11000) {
    if (e.keyPattern?.upi) throw new AppError(409, 'A student with this UPI already exists in this school');
    if (e.keyPattern?.admissionNumber) {
      throw new AppError(409, 'A student with this admission number already exists in this school');
    }
    throw new AppError(409, 'Duplicate student record');
  }
  throw err;
}

// --------------------------------------------------------------------- Parents

export const listParents = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const filter: Record<string, unknown> = { schoolId, role: 'PARENT' };

  if (typeof req.query.search === 'string' && req.query.search.trim() !== '') {
    const rx = new RegExp(escapeRegex(req.query.search.trim()), 'i');
    filter.$or = [{ firstName: rx }, { lastName: rx }, { email: rx }, { phone: rx }];
  }

  const parents = await User.find(filter)
    .select('firstName lastName email phone isActive')
    .sort({ firstName: 1, lastName: 1 })
    .limit(25)
    .lean();

  const parentIds = parents.map((p) => p._id);
  const childrenByParent = new Map<string, { _id: string; fullName: string; admissionNumber: string }[]>();

  if (parentIds.length > 0) {
    const students = await Student.find({ schoolId, 'guardians.parentUserId': { $in: parentIds } })
      .select('firstName middleName lastName admissionNumber guardians')
      .lean();

    for (const s of students) {
      const fullName = [s.firstName, s.middleName, s.lastName].filter(Boolean).join(' ');
      for (const g of s.guardians) {
        const pid = String(g.parentUserId);
        const list = childrenByParent.get(pid) ?? [];
        list.push({ _id: String(s._id), fullName, admissionNumber: s.admissionNumber });
        childrenByParent.set(pid, list);
      }
    }
  }

  res.json({
    success: true,
    data: {
      parents: parents.map((p) => ({
        ...p,
        children: childrenByParent.get(String(p._id)) ?? [],
      })),
    },
  });
});

// -------------------------------------------------------------------- Students

export const admitStudent = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof admitStudentSchema>;

  const gradeId = toObjectId(input.currentGradeId, 'grade');
  const streamId = toObjectId(input.currentStreamId, 'stream');

  const [grade, stream] = await Promise.all([
    Grade.findOne({ _id: gradeId, schoolId }).select('_id').lean(),
    Stream.findOne({ _id: streamId, schoolId, gradeId }).select('_id').lean(),
  ]);
  if (!grade) throw new AppError(404, 'Grade not found');
  if (!stream) throw new AppError(400, 'Stream does not belong to the selected grade');

  const session = await mongoose.startSession();
  try {
    let createdStudentId!: mongoose.Types.ObjectId;
    let linkedExistingParent = false;
    let temporaryPassword: string | undefined;

    await session.withTransaction(async () => {
      let parentId: mongoose.Types.ObjectId;

      if ('parentUserId' in input.guardian) {
        const existing = await User.findOne({
          _id: toObjectId(input.guardian.parentUserId, 'parent'),
          schoolId,
          role: 'PARENT',
        })
          .select('_id')
          .session(session);
        if (!existing) throw new AppError(404, 'Parent account not found in this school');
        parentId = existing._id;
        linkedExistingParent = true;
      } else {
        const g = input.guardian;
        // Sibling linking: reuse an existing PARENT in the same school matching email OR phone.
        const existingSameSchool = await User.findOne({
          schoolId,
          role: 'PARENT',
          $or: [{ email: g.email }, { phone: g.phone }],
        })
          .select('_id')
          .session(session);

        if (existingSameSchool) {
          parentId = existingSameSchool._id;
          linkedExistingParent = true;
        } else {
          // Guard against globally unique email collisions across other roles or schools.
          const emailTaken = await User.exists({ email: g.email }).session(session);
          if (emailTaken) {
            throw new AppError(409, 'This email is already registered to another account');
          }

          const rawPassword = g.password ?? crypto.randomBytes(6).toString('hex');
          if (!g.password) temporaryPassword = rawPassword;
          const passwordHash = await bcrypt.hash(rawPassword, 12);

          const [newParent] = await User.create(
            [
              {
                schoolId,
                firstName: g.firstName,
                lastName: g.lastName,
                email: g.email,
                phone: g.phone,
                passwordHash,
                role: 'PARENT',
                isActive: true,
                mustChangePassword: true,
              },
            ],
            { session },
          );
          parentId = newParent._id;
        }
      }

      const [student] = await Student.create(
        [
          {
            schoolId,
            admissionNumber: input.admissionNumber,
            ...(input.upi ? { upi: input.upi } : {}),
            ...(input.birthCertificateNumber ? { birthCertificateNumber: input.birthCertificateNumber } : {}),
            firstName: input.firstName,
            ...(input.middleName ? { middleName: input.middleName } : {}),
            lastName: input.lastName,
            gender: input.gender,
            dateOfBirth: input.dateOfBirth,
            ...(input.photoUrl ? { photoUrl: input.photoUrl } : {}),
            currentGradeId: grade._id,
            currentStreamId: stream._id,
            ...(input.admissionDate ? { admissionDate: input.admissionDate } : {}),
            boardingStatus: input.boardingStatus,
            ...(input.medicalNotes ? { medicalNotes: input.medicalNotes } : {}),
            status: 'ACTIVE',
            guardians: [
              {
                parentUserId: parentId,
                relationship: input.guardian.relationship,
                isPrimary: true,
              },
            ],
          },
        ],
        { session },
      );

      createdStudentId = student._id;
    });

    const student = await populateStudent(Student.findOne({ _id: createdStudentId, schoolId })).lean();
    res.status(201).json({
      success: true,
      message: linkedExistingParent
        ? 'Student admitted and linked to existing parent account'
        : 'Student admitted and new parent account created',
      data: {
        student,
        linkedExistingParent,
        ...(temporaryPassword ? { temporaryPassword } : {}),
      },
    });
  } catch (err) {
    handleStudentDupError(err);
  } finally {
    await session.endSession();
  }
});

export const listStudents = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);

  const page = Math.max(1, Number.parseInt(String(req.query.page ?? '1'), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(req.query.limit ?? '20'), 10) || 20));
  const skip = (page - 1) * limit;

  const filter: Record<string, unknown> = { schoolId };

  if (typeof req.query.gradeId === 'string' && req.query.gradeId !== '') {
    filter.currentGradeId = toObjectId(req.query.gradeId, 'grade');
  }
  if (typeof req.query.streamId === 'string' && req.query.streamId !== '') {
    filter.currentStreamId = toObjectId(req.query.streamId, 'stream');
  }
  if (typeof req.query.status === 'string' && req.query.status !== '') {
    if (!STUDENT_STATUSES.includes(req.query.status as StudentStatus)) {
      throw new AppError(400, 'Invalid status filter');
    }
    filter.status = req.query.status;
  }
  if (typeof req.query.gender === 'string' && req.query.gender !== '') {
    if (!GENDERS.includes(req.query.gender as Gender)) {
      throw new AppError(400, 'Invalid gender filter');
    }
    filter.gender = req.query.gender;
  }
  if (typeof req.query.boardingStatus === 'string' && req.query.boardingStatus !== '') {
    if (!BOARDING_STATUSES.includes(req.query.boardingStatus as BoardingStatus)) {
      throw new AppError(400, 'Invalid boarding status filter');
    }
    filter.boardingStatus = req.query.boardingStatus;
  }
  if (typeof req.query.search === 'string' && req.query.search.trim() !== '') {
    const rx = new RegExp(escapeRegex(req.query.search.trim()), 'i');
    filter.$or = [
      { firstName: rx },
      { middleName: rx },
      { lastName: rx },
      { admissionNumber: rx },
      { upi: rx },
    ];
  }

  const [students, total] = await Promise.all([
    Student.find(filter)
      .populate('currentGradeId', 'name order level')
      .populate('currentStreamId', 'name')
      .populate('guardians.parentUserId', 'firstName lastName email phone')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Student.countDocuments(filter),
  ]);

  res.json({
    success: true,
    data: {
      students,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    },
  });
});

export const getStudent = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const student = await populateStudent(Student.findOne({ _id: toObjectId(req.params.id), schoolId })).lean();
  if (!student) throw new AppError(404, 'Student not found');

  const parentIds = student.guardians
    .map((g) => {
      const p = g.parentUserId as { _id?: mongoose.Types.ObjectId } | mongoose.Types.ObjectId | null;
      if (!p) return null;
      return '_id' in p && p._id ? p._id : p;
    })
    .filter((id): id is mongoose.Types.ObjectId => Boolean(id));

  const siblings =
    parentIds.length > 0
      ? await Student.find({
          schoolId,
          _id: { $ne: student._id },
          'guardians.parentUserId': { $in: parentIds },
        })
          .select('admissionNumber firstName middleName lastName status currentGradeId currentStreamId')
          .populate('currentGradeId', 'name')
          .populate('currentStreamId', 'name')
          .lean()
      : [];

  res.json({ success: true, data: { student, siblings } });
});

export const updateStudent = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof updateStudentSchema>;

  const doc = await Student.findOne({ _id: toObjectId(req.params.id), schoolId });
  if (!doc) throw new AppError(404, 'Student not found');

  if (input.currentGradeId !== undefined || input.currentStreamId !== undefined) {
    const nextGradeId = input.currentGradeId ? toObjectId(input.currentGradeId, 'grade') : doc.currentGradeId;
    const nextStreamId = input.currentStreamId ? toObjectId(input.currentStreamId, 'stream') : doc.currentStreamId;
    const [grade, stream] = await Promise.all([
      Grade.exists({ _id: nextGradeId, schoolId }),
      Stream.exists({ _id: nextStreamId, schoolId, gradeId: nextGradeId }),
    ]);
    if (!grade) throw new AppError(404, 'Grade not found');
    if (!stream) throw new AppError(400, 'Stream does not belong to the selected grade');
    doc.currentGradeId = nextGradeId;
    doc.currentStreamId = nextStreamId;
  }

  if (input.admissionNumber !== undefined) doc.admissionNumber = input.admissionNumber;
  if (input.upi !== undefined) doc.upi = input.upi ?? undefined;
  if (input.birthCertificateNumber !== undefined) {
    doc.birthCertificateNumber = input.birthCertificateNumber ?? undefined;
  }
  if (input.firstName !== undefined) doc.firstName = input.firstName;
  if (input.middleName !== undefined) doc.middleName = input.middleName ?? undefined;
  if (input.lastName !== undefined) doc.lastName = input.lastName;
  if (input.gender !== undefined) doc.gender = input.gender;
  if (input.dateOfBirth !== undefined) doc.dateOfBirth = input.dateOfBirth;
  if (input.photoUrl !== undefined) doc.photoUrl = input.photoUrl ?? undefined;
  if (input.boardingStatus !== undefined) doc.boardingStatus = input.boardingStatus;
  if (input.medicalNotes !== undefined) doc.medicalNotes = input.medicalNotes ?? undefined;
  if (input.status !== undefined) doc.status = input.status;

  await doc.save().catch(handleStudentDupError);

  const student = await populateStudent(Student.findOne({ _id: doc._id, schoolId })).lean();
  res.json({ success: true, message: 'Student updated', data: { student } });
});

export const promoteStudents = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof promoteStudentsSchema>;

  const filter: Record<string, unknown> = { schoolId, status: 'ACTIVE' };
  if (input.studentIds && input.studentIds.length > 0) {
    filter._id = { $in: input.studentIds.map((id) => toObjectId(id, 'student')) };
  } else if (input.sourceStreamId) {
    filter.currentStreamId = toObjectId(input.sourceStreamId, 'source stream');
  }

  if (input.action === 'GRADUATE') {
    const result = await Student.updateMany(filter, { $set: { status: 'GRADUATED' } });
    res.json({
      success: true,
      message: `${result.modifiedCount} learner${result.modifiedCount === 1 ? '' : 's'} marked as graduated`,
      data: {
        matchedCount: result.matchedCount,
        modifiedCount: result.modifiedCount,
        action: input.action,
      },
    });
    return;
  }

  const targetGradeId = toObjectId(input.targetGradeId, 'target grade');
  const targetStreamId = toObjectId(input.targetStreamId, 'target stream');

  if (input.sourceStreamId && !input.studentIds && input.sourceStreamId === input.targetStreamId) {
    throw new AppError(400, 'Target stream must be different from source stream');
  }

  const [targetGrade, targetStream] = await Promise.all([
    Grade.findOne({ _id: targetGradeId, schoolId }).select('_id name').lean(),
    Stream.findOne({ _id: targetStreamId, schoolId, gradeId: targetGradeId }).select('_id name').lean(),
  ]);
  if (!targetGrade) throw new AppError(404, 'Target grade not found');
  if (!targetStream) throw new AppError(400, 'Target stream does not belong to the target grade');

  const result = await Student.updateMany(filter, {
    $set: { currentGradeId: targetGrade._id, currentStreamId: targetStream._id },
  });

  res.json({
    success: true,
    message: `${result.modifiedCount} learner${result.modifiedCount === 1 ? '' : 's'} promoted to ${targetGrade.name} ${targetStream.name}`,
    data: {
      matchedCount: result.matchedCount,
      modifiedCount: result.modifiedCount,
      action: input.action,
    },
  });
});
