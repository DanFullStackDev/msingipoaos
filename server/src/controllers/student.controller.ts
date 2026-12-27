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
import { phoneLookupVariants } from '../utils/phone';
import { getTeacherAssignedStreamIds } from '../utils/teacherScope';
import { getSchoolId, toObjectId } from '../utils/tenant';
import {
  admitStudentSchema,
  promoteStudentsSchema,
  updateStudentSchema,
} from '../validators/student.validators';

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const GENERIC_EMAIL_CONFLICT_MSG =
  'Unable to use this email address. Please use a different email or link an existing account.';

async function buildSensitiveStreamAccess(
  req: Request,
  schoolId: mongoose.Types.ObjectId,
): Promise<'ALL' | Set<string>> {
  const role = req.user!.role;
  if (role === 'SCHOOL_ADMIN' || role === 'DEPUTY_HEAD') return 'ALL';
  if (role === 'CLASS_TEACHER' || role === 'SUBJECT_TEACHER') {
    const ids = await getTeacherAssignedStreamIds(schoolId, role, req.user!.userId);
    return new Set(ids.map(String));
  }
  return new Set<string>();
}

function getStreamIdString(currentStreamId: unknown): string {
  if (!currentStreamId) return '';
  if (typeof currentStreamId === 'object' && '_id' in (currentStreamId as Record<string, unknown>)) {
    return String((currentStreamId as { _id: unknown })._id ?? '');
  }
  return String(currentStreamId);
}

function projectStudentForCaller<T extends Record<string, unknown>>(
  student: T,
  access: 'ALL' | Set<string>,
): { student: T & { piiRestricted?: boolean }; canSeeSensitive: boolean } {
  const streamIdStr = getStreamIdString(student.currentStreamId);
  const canSeeSensitive = access === 'ALL' || (Boolean(streamIdStr) && access.has(streamIdStr));
  if (canSeeSensitive) {
    return { student, canSeeSensitive: true };
  }
  const rest: Record<string, unknown> = { ...student };
  delete rest.medicalNotes;
  delete rest.birthCertificateNumber;
  rest.guardians = [];
  rest.piiRestricted = true;
  return { student: rest as T & { piiRestricted?: boolean }, canSeeSensitive: false };
}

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
    if (e.keyPattern?.email) {
      throw new AppError(409, GENERIC_EMAIL_CONFLICT_MSG);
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
    const q = req.query.search.trim();
    const rx = new RegExp(escapeRegex(q), 'i');
    const variants = /\d{6,}/.test(q.replace(/[\s\-().]/g, '')) ? phoneLookupVariants(q) : [];
    filter.$or = [
      { firstName: rx },
      { lastName: rx },
      { email: rx },
      { phone: rx },
      ...(variants.length > 0 ? [{ phone: { $in: variants } }] : []),
    ];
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
    Grade.findOne({ _id: gradeId, schoolId }).select('_id name').lean(),
    Stream.findOne({ _id: streamId, schoolId, gradeId }).select('_id name capacity').lean(),
  ]);
  if (!grade) throw new AppError(404, 'Grade not found');
  if (!stream) throw new AppError(400, 'Stream does not belong to the selected grade');

  const session = await mongoose.startSession();
  try {
    let createdStudentId!: mongoose.Types.ObjectId;
    let linkedExistingParent = false;
    let temporaryPassword: string | undefined;

    await session.withTransaction(async () => {
      const activeInStream = await Student.countDocuments({
        schoolId,
        currentStreamId: stream._id,
        status: 'ACTIVE',
      }).session(session);
      if (activeInStream + 1 > stream.capacity) {
        throw new AppError(
          409,
          `Stream "${grade.name} ${stream.name}" has reached its capacity of ${stream.capacity} active learners.`,
        );
      }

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
        // 1. Safe sibling linking: match existing same-school parent by normalized email first.
        const emailMatch = await User.findOne({
          schoolId,
          role: 'PARENT',
          email: g.email,
        })
          .select('_id')
          .session(session);

        if (emailMatch) {
          parentId = emailMatch._id;
          linkedExistingParent = true;
        } else {
          // 2. If no email match, check normalized phone — do NOT silently link; ask admin to confirm.
          const phoneMatch = await User.findOne({
            schoolId,
            role: 'PARENT',
            phone: { $in: phoneLookupVariants(g.phone) },
          })
            .select('_id firstName lastName email phone')
            .session(session)
            .lean();

          if (phoneMatch) {
            throw new AppError(
              409,
              `A parent account in this school (${phoneMatch.firstName} ${phoneMatch.lastName}) already uses this phone number. Confirm if you want to link this learner as a sibling.`,
              undefined,
              {
                code: 'PHONE_MATCH_FOUND',
                candidateParent: {
                  _id: String(phoneMatch._id),
                  firstName: phoneMatch.firstName,
                  lastName: phoneMatch.lastName,
                  email: phoneMatch.email,
                  phone: phoneMatch.phone ?? g.phone,
                },
              },
            );
          }

          // 3. Guard against globally unique email collisions without leaking cross-tenant existence.
          const emailTaken = await User.exists({ email: g.email }).session(session);
          if (emailTaken) {
            throw new AppError(409, GENERIC_EMAIL_CONFLICT_MSG);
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

  const [students, total, sensitiveAccess] = await Promise.all([
    Student.find(filter)
      .populate('currentGradeId', 'name order level')
      .populate('currentStreamId', 'name')
      .populate('guardians.parentUserId', 'firstName lastName email phone')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Student.countDocuments(filter),
    buildSensitiveStreamAccess(req, schoolId),
  ]);

  const projectedStudents = students.map(
    (s) => projectStudentForCaller(s as unknown as Record<string, unknown>, sensitiveAccess).student,
  );

  res.json({
    success: true,
    data: {
      students: projectedStudents,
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
  const [rawStudent, sensitiveAccess] = await Promise.all([
    populateStudent(Student.findOne({ _id: toObjectId(req.params.id), schoolId })).lean(),
    buildSensitiveStreamAccess(req, schoolId),
  ]);
  if (!rawStudent) throw new AppError(404, 'Student not found');

  const { student, canSeeSensitive } = projectStudentForCaller(
    rawStudent as unknown as Record<string, unknown>,
    sensitiveAccess,
  );

  const parentIds = canSeeSensitive
    ? rawStudent.guardians
        .map((g) => {
          const p = g.parentUserId as { _id?: mongoose.Types.ObjectId } | mongoose.Types.ObjectId | null;
          if (!p) return null;
          return '_id' in p && p._id ? p._id : p;
        })
        .filter((id): id is mongoose.Types.ObjectId => Boolean(id))
    : [];

  const siblings =
    canSeeSensitive && parentIds.length > 0
      ? await Student.find({
          schoolId,
          _id: { $ne: rawStudent._id },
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

  const nextGradeId = input.currentGradeId ? toObjectId(input.currentGradeId, 'grade') : doc.currentGradeId;
  const nextStreamId = input.currentStreamId ? toObjectId(input.currentStreamId, 'stream') : doc.currentStreamId;
  const nextStatus = input.status ?? doc.status;
  const changingStream = !nextStreamId.equals(doc.currentStreamId);
  const becomingActive = doc.status !== 'ACTIVE' && nextStatus === 'ACTIVE';

  if (input.currentGradeId !== undefined || input.currentStreamId !== undefined || becomingActive) {
    const [grade, stream] = await Promise.all([
      Grade.findOne({ _id: nextGradeId, schoolId }).select('_id name').lean(),
      Stream.findOne({ _id: nextStreamId, schoolId, gradeId: nextGradeId }).select('_id name capacity').lean(),
    ]);
    if (!grade) throw new AppError(404, 'Grade not found');
    if (!stream) throw new AppError(400, 'Stream does not belong to the selected grade');
    if (nextStatus === 'ACTIVE' && (changingStream || becomingActive)) {
      const activeCount = await Student.countDocuments({
        schoolId,
        currentStreamId: nextStreamId,
        status: 'ACTIVE',
        _id: { $ne: doc._id },
      });
      if (activeCount + 1 > stream.capacity) {
        throw new AppError(
          409,
          `Stream "${grade.name} ${stream.name}" has reached its capacity of ${stream.capacity} active learners.`,
        );
      }
    }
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
    const uniqueIds = [...new Set(input.studentIds)].map((id) => toObjectId(id, 'student'));
    filter._id = { $in: uniqueIds };
  } else if (input.sourceStreamId) {
    filter.currentStreamId = toObjectId(input.sourceStreamId, 'source stream');
  }

  const matchedStudents = await Student.find(filter)
    .select('_id currentGradeId currentStreamId')
    .lean();

  if (matchedStudents.length === 0) {
    throw new AppError(400, 'No active learners matched the selection');
  }

  const sourceGradeIds = [...new Set(matchedStudents.map((s) => String(s.currentGradeId)))];
  if (sourceGradeIds.length > 1) {
    throw new AppError(400, 'All selected learners must belong to the same source grade');
  }

  const sourceGrade = await Grade.findOne({
    _id: new mongoose.Types.ObjectId(sourceGradeIds[0]),
    schoolId,
  })
    .select('_id name order')
    .lean();
  if (!sourceGrade) throw new AppError(404, 'Source grade not found');

  const matchedIds = matchedStudents.map((s) => s._id);

  if (input.action === 'GRADUATE') {
    const highestGrade = await Grade.findOne({ schoolId })
      .sort({ order: -1 })
      .select('_id name order')
      .lean();
    if (!highestGrade || sourceGrade.order < highestGrade.order) {
      throw new AppError(
        400,
        `Graduation is only allowed from the school’s highest grade (${highestGrade?.name ?? 'final grade'}). Learners in ${sourceGrade.name} must be promoted instead.`,
      );
    }

    const result = await Student.updateMany(
      { schoolId, status: 'ACTIVE', _id: { $in: matchedIds } },
      { $set: { status: 'GRADUATED' } },
    );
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
    Grade.findOne({ _id: targetGradeId, schoolId }).select('_id name order').lean(),
    Stream.findOne({ _id: targetStreamId, schoolId, gradeId: targetGradeId }).select('_id name capacity').lean(),
  ]);
  if (!targetGrade) throw new AppError(404, 'Target grade not found');
  if (!targetStream) throw new AppError(400, 'Target stream does not belong to the target grade');

  if (targetGrade.order !== sourceGrade.order + 1 && !input.allowSkip) {
    throw new AppError(
      400,
      `Cannot promote from ${sourceGrade.name} directly to ${targetGrade.name}. Target grade must be the immediate next grade unless the grade-skip override is enabled.`,
    );
  }

  const session = await mongoose.startSession();
  try {
    let matchedCount = 0;
    let modifiedCount = 0;

    await session.withTransaction(async () => {
      const existingInTarget = await Student.countDocuments({
        schoolId,
        currentStreamId: targetStream._id,
        status: 'ACTIVE',
        _id: { $nin: matchedIds },
      }).session(session);

      if (existingInTarget + matchedIds.length > targetStream.capacity) {
        const available = Math.max(0, targetStream.capacity - existingInTarget);
        throw new AppError(
          409,
          `Target stream "${targetGrade.name} ${targetStream.name}" exceeds capacity (${existingInTarget}/${targetStream.capacity} occupied; ${available} slot${available === 1 ? '' : 's'} available for ${matchedIds.length} learner${matchedIds.length === 1 ? '' : 's'}).`,
        );
      }

      const result = await Student.updateMany(
        { schoolId, status: 'ACTIVE', _id: { $in: matchedIds } },
        { $set: { currentGradeId: targetGrade._id, currentStreamId: targetStream._id } },
        { session },
      );
      matchedCount = result.matchedCount;
      modifiedCount = result.modifiedCount;
    });

    res.json({
      success: true,
      message: `${modifiedCount} learner${modifiedCount === 1 ? '' : 's'} promoted to ${targetGrade.name} ${targetStream.name}`,
      data: {
        matchedCount,
        modifiedCount,
        action: input.action,
      },
    });
  } finally {
    await session.endSession();
  }
});
