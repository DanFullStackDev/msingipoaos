import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { STAFF_ROLES, TEACHER_ROLES, Role } from '../constants';
import { AcademicYear } from '../models/AcademicYear';
import { Grade } from '../models/Grade';
import { LearningArea } from '../models/LearningArea';
import { Stream } from '../models/Stream';
import { TeacherAssignment } from '../models/TeacherAssignment';
import { User } from '../models/User';
import { AppError, asyncHandler } from '../utils/http';
import { normalizeKenyanPhone } from '../utils/phone';
import { getSchoolId, toObjectId } from '../utils/tenant';
import {
  createAssignmentSchema,
  createStaffSchema,
  updateStaffSchema,
} from '../validators/staff.validators';

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const STAFF_SELECT = 'firstName lastName email phone role isActive lastLogin createdAt updatedAt';
const GENERIC_EMAIL_CONFLICT_MSG =
  'Unable to use this email address. Please use a different email or link an existing account.';
const DEPUTY_MANAGEABLE_ROLES = new Set<Role>(['CLASS_TEACHER', 'SUBJECT_TEACHER']);

// ----------------------------------------------------------------------- Staff

export const listStaff = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const filter: Record<string, unknown> = { schoolId, role: { $in: STAFF_ROLES } };

  if (typeof req.query.role === 'string' && req.query.role !== '') {
    if (!STAFF_ROLES.includes(req.query.role as Role)) {
      throw new AppError(400, 'Invalid role filter');
    }
    filter.role = req.query.role;
  }

  if (req.query.isActive === 'true') filter.isActive = true;
  else if (req.query.isActive === 'false') filter.isActive = false;

  if (typeof req.query.search === 'string' && req.query.search.trim() !== '') {
    const rx = new RegExp(escapeRegex(req.query.search.trim()), 'i');
    filter.$or = [{ firstName: rx }, { lastName: rx }, { email: rx }, { phone: rx }];
  }

  const staff = await User.find(filter).select(STAFF_SELECT).sort({ createdAt: -1 }).lean();
  res.json({ success: true, count: staff.length, data: { staff } });
});

export const createStaff = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof createStaffSchema>;

  if (req.user!.role === 'DEPUTY_HEAD' && !DEPUTY_MANAGEABLE_ROLES.has(input.role)) {
    throw new AppError(403, 'Deputy Heads can only create Class Teacher and Subject Teacher accounts');
  }

  const existing = await User.exists({ email: input.email });
  if (existing) throw new AppError(409, GENERIC_EMAIL_CONFLICT_MSG);

  const normalizedPhone = input.phone ? normalizeKenyanPhone(input.phone) : undefined;
  const passwordHash = await bcrypt.hash(input.password, 12);
  const created = await User.create({
    schoolId,
    firstName: input.firstName,
    lastName: input.lastName,
    email: input.email,
    phone: normalizedPhone,
    passwordHash,
    role: input.role,
    isActive: true,
    mustChangePassword: true,
  }).catch((err) => {
    if (err?.code === 11000) throw new AppError(409, GENERIC_EMAIL_CONFLICT_MSG);
    throw err;
  });

  const staff = await User.findOne({ _id: created._id, schoolId }).select(STAFF_SELECT).lean();
  res.status(201).json({ success: true, message: 'Staff member created', data: { staff } });
});

export const updateStaff = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof updateStaffSchema>;

  const doc = await User.findOne({ _id: toObjectId(req.params.id), schoolId, role: { $in: STAFF_ROLES } });
  if (!doc) throw new AppError(404, 'Staff member not found');

  if (String(doc._id) === req.user!.userId && input.isActive === false) {
    throw new AppError(400, 'You cannot deactivate your own account');
  }
  if (
    doc.role === 'SCHOOL_ADMIN' &&
    (req.user!.role !== 'SCHOOL_ADMIN' || input.role !== undefined || input.isActive === false)
  ) {
    throw new AppError(403, 'School Admin accounts cannot be modified or deactivated here');
  }
  if (req.user!.role === 'DEPUTY_HEAD') {
    if (!DEPUTY_MANAGEABLE_ROLES.has(doc.role)) {
      throw new AppError(
        403,
        'Only a School Admin can modify, reset passwords, or change status for Deputy Head or Bursar accounts',
      );
    }
    if (input.role !== undefined && !DEPUTY_MANAGEABLE_ROLES.has(input.role)) {
      throw new AppError(
        403,
        'Only a School Admin can assign the Deputy Head or Bursar role',
      );
    }
  }

  let shouldRevokeSessions = false;
  if (input.firstName !== undefined) doc.firstName = input.firstName;
  if (input.lastName !== undefined) doc.lastName = input.lastName;
  if (input.phone !== undefined) {
    doc.phone = input.phone ? normalizeKenyanPhone(input.phone) : undefined;
  }
  if (input.role !== undefined) {
    if (input.role !== doc.role) shouldRevokeSessions = true;
    doc.role = input.role;
  }
  if (input.isActive !== undefined) {
    if (input.isActive === false && doc.isActive !== false) shouldRevokeSessions = true;
    doc.isActive = input.isActive;
  }
  if (input.password !== undefined) {
    doc.passwordHash = await bcrypt.hash(input.password, 12);
    doc.mustChangePassword = true;
    shouldRevokeSessions = true;
  }
  if (shouldRevokeSessions) {
    doc.tokenVersion = (doc.tokenVersion ?? 0) + 1;
  }

  await doc.save();

  const staff = await User.findOne({ _id: doc._id, schoolId }).select(STAFF_SELECT).lean();
  res.json({ success: true, message: 'Staff member updated', data: { staff } });
});

// --------------------------------------------------------- Teacher assignments

const populateAssignment = (q: ReturnType<typeof TeacherAssignment.findOne>) =>
  q
    .populate('teacherId', 'firstName lastName email role')
    .populate('gradeId', 'name order level')
    .populate('streamId', 'name')
    .populate('learningAreaId', 'name code level');

export const listAssignments = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);

  const yearQuery =
    typeof req.query.academicYearId === 'string' && req.query.academicYearId.trim() !== ''
      ? { _id: toObjectId(req.query.academicYearId, 'academic year'), schoolId }
      : { schoolId, isCurrent: true };

  const academicYear = await AcademicYear.findOne(yearQuery).select('name').lean();
  if (!academicYear) {
    res.json({ success: true, data: { academicYear: null, assignments: [] } });
    return;
  }

  const filter: Record<string, unknown> = { schoolId, academicYearId: academicYear._id };
  if (typeof req.query.gradeId === 'string' && req.query.gradeId !== '') {
    filter.gradeId = toObjectId(req.query.gradeId, 'grade');
  }
  if (typeof req.query.streamId === 'string' && req.query.streamId !== '') {
    filter.streamId = toObjectId(req.query.streamId, 'stream');
  }
  if (typeof req.query.teacherId === 'string' && req.query.teacherId !== '') {
    filter.teacherId = toObjectId(req.query.teacherId, 'teacher');
  }

  const assignments = await TeacherAssignment.find(filter)
    .populate('teacherId', 'firstName lastName email role')
    .populate('gradeId', 'name order level')
    .populate('streamId', 'name')
    .populate('learningAreaId', 'name code level')
    .sort({ createdAt: -1 })
    .lean();

  res.json({
    success: true,
    data: {
      academicYear: { _id: academicYear._id, name: academicYear.name },
      assignments,
    },
  });
});

export const createAssignment = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof createAssignmentSchema>;

  const yearQuery = input.academicYearId
    ? { _id: toObjectId(input.academicYearId, 'academic year'), schoolId }
    : { schoolId, isCurrent: true };
  const academicYear = await AcademicYear.findOne(yearQuery).select('_id name').lean();
  if (!academicYear) {
    throw new AppError(400, 'Activate an academic year in Academics before assigning teachers');
  }

  const teacherId = toObjectId(input.teacherId, 'teacher');
  const gradeId = toObjectId(input.gradeId, 'grade');
  const streamId = toObjectId(input.streamId, 'stream');
  const learningAreaId = toObjectId(input.learningAreaId, 'learning area');

  const [teacher, grade, stream, learningArea] = await Promise.all([
    User.exists({ _id: teacherId, schoolId, role: { $in: TEACHER_ROLES }, isActive: true }),
    Grade.findOne({ _id: gradeId, schoolId }).select('_id level name').lean(),
    Stream.findOne({ _id: streamId, schoolId, gradeId }).select('_id').lean(),
    LearningArea.findOne({ _id: learningAreaId, schoolId }).select('_id level name').lean(),
  ]);

  if (!teacher) throw new AppError(400, 'Teacher must be an active Class or Subject Teacher at this school');
  if (!grade) throw new AppError(404, 'Grade not found');
  if (!stream) throw new AppError(400, 'Stream does not belong to the selected grade');
  if (!learningArea) throw new AppError(404, 'Learning area not found');
  if (learningArea.level !== grade.level) {
    throw new AppError(400, `${learningArea.name} does not belong to the same CBE level as ${grade.name}`);
  }

  const created = await TeacherAssignment.create({
    schoolId,
    academicYearId: academicYear._id,
    teacherId,
    gradeId: grade._id,
    streamId: stream._id,
    learningAreaId: learningArea._id,
  }).catch((err) => {
    if (err?.code === 11000) {
      throw new AppError(409, 'A teacher is already assigned to this learning area for this stream and year');
    }
    throw err;
  });

  const assignment = await populateAssignment(TeacherAssignment.findOne({ _id: created._id, schoolId })).lean();
  res.status(201).json({
    success: true,
    message: 'Teacher assigned successfully',
    data: { assignment },
  });
});

export const deleteAssignment = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const result = await TeacherAssignment.deleteOne({ _id: toObjectId(req.params.id), schoolId });
  if (result.deletedCount === 0) throw new AppError(404, 'Assignment not found');
  res.json({ success: true, message: 'Assignment removed' });
});
