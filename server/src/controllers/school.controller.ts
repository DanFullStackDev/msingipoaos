import crypto from 'node:crypto';
import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import mongoose, { Types } from 'mongoose';
import { z } from 'zod';
import { SCHOOL_LEVEL_TO_CURRICULUM_LEVELS } from '../constants';
import { Grade } from '../models/Grade';
import { LearningArea } from '../models/LearningArea';
import { School } from '../models/School';
import { User } from '../models/User';
import { AppError, asyncHandler } from '../utils/http';
import { toObjectId } from '../utils/tenant';
import {
  createSchoolSchema,
  resetAdminPasswordSchema,
  updateSchoolSchema,
  updateSchoolStatusSchema,
} from '../validators/school.validators';

export { createSchoolSchema, resetAdminPasswordSchema, updateSchoolSchema, updateSchoolStatusSchema };

const GENERIC_EMAIL_CONFLICT_MSG =
  'Unable to use this email address. Please use a different email or link an existing account.';

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

const TEMP_UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const TEMP_LOWER = 'abcdefghijkmnopqrstuvwxyz';
const TEMP_DIGITS = '23456789';
const TEMP_SYMBOLS = '!@#$%&*';
const TEMP_ALL = TEMP_UPPER + TEMP_LOWER + TEMP_DIGITS + TEMP_SYMBOLS;

function generateTemporaryPassword(length = 12): string {
  const chars = [
    TEMP_UPPER[crypto.randomInt(TEMP_UPPER.length)],
    TEMP_LOWER[crypto.randomInt(TEMP_LOWER.length)],
    TEMP_DIGITS[crypto.randomInt(TEMP_DIGITS.length)],
    TEMP_SYMBOLS[crypto.randomInt(TEMP_SYMBOLS.length)],
  ];
  while (chars.length < length) {
    chars.push(TEMP_ALL[crypto.randomInt(TEMP_ALL.length)]);
  }
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

interface SchoolAdminSummary {
  _id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  isActive: boolean;
  mustChangePassword: boolean;
  lastLogin: Date | null;
}

async function attachAdminsToSchools<T extends { _id: Types.ObjectId | unknown }>(
  schools: T[],
): Promise<(T & { admins: SchoolAdminSummary[] })[]> {
  if (schools.length === 0) return [];
  const schoolIds = schools.map((s) => new Types.ObjectId(String(s._id)));
  const admins = await User.find({ schoolId: { $in: schoolIds }, role: 'SCHOOL_ADMIN' })
    .select('_id schoolId firstName lastName email phone isActive mustChangePassword lastLogin')
    .sort({ createdAt: 1 })
    .lean();

  const bySchool = new Map<string, SchoolAdminSummary[]>();
  for (const a of admins) {
    const key = String(a.schoolId);
    const list = bySchool.get(key) ?? [];
    list.push({
      _id: String(a._id),
      firstName: a.firstName,
      lastName: a.lastName,
      email: a.email,
      phone: a.phone ?? null,
      isActive: a.isActive,
      mustChangePassword: Boolean(a.mustChangePassword),
      lastLogin: a.lastLogin ?? null,
    });
    bySchool.set(key, list);
  }

  return schools.map((s) => ({
    ...s,
    admins: bySchool.get(String(s._id)) ?? [],
  }));
}

export const createSchool = asyncHandler(async (req: Request, res: Response) => {
  const input = req.body as z.infer<typeof createSchoolSchema>;

  // Friendly pre-checks (unique indexes remain the real guarantee).
  const baseSlug = slugify(input.name) || input.code.toLowerCase();
  const [codeTaken, adminEmailTaken, slugTaken] = await Promise.all([
    School.exists({ code: input.code }),
    User.exists({ email: input.admin.email }),
    School.exists({ slug: baseSlug }),
  ]);
  if (codeTaken) throw new AppError(409, `School code "${input.code}" is already in use`);
  if (adminEmailTaken) throw new AppError(409, GENERIC_EMAIL_CONFLICT_MSG);

  let slug = slugTaken ? `${baseSlug}-${input.code.toLowerCase()}` : baseSlug;
  if (slugTaken && (await School.exists({ slug }))) {
    slug = `${baseSlug.slice(0, 48)}-${crypto.randomBytes(3).toString('hex')}`;
  }

  const passwordHash = await bcrypt.hash(input.admin.password, 12);

  // School + its first SCHOOL_ADMIN are created atomically. Requires a replica set / Atlas.
  const session = await mongoose.startSession();
  try {
    let result!: { school: InstanceType<typeof School>; admin: InstanceType<typeof User> };
    await session.withTransaction(async () => {
      const [school] = await School.create(
        [
          {
            name: input.name,
            slug,
            code: input.code,
            email: input.email,
            phone: input.phone,
            address: input.address,
            logoUrl: input.logoUrl,
            levelsOffered: input.levelsOffered,
            subscriptionStatus: 'TRIAL',
            isActive: true,
          },
        ],
        { session },
      );
      const [admin] = await User.create(
        [
          {
            schoolId: school._id,
            firstName: input.admin.firstName,
            lastName: input.admin.lastName,
            email: input.admin.email,
            phone: input.admin.phone,
            passwordHash,
            role: 'SCHOOL_ADMIN',
            mustChangePassword: true,
          },
        ],
        { session },
      );
      result = { school, admin };
    });

    const [enrichedSchool] = await attachAdminsToSchools([result.school.toJSON()]);

    res.status(201).json({
      success: true,
      message: 'School onboarded successfully',
      data: {
        school: enrichedSchool,
        admin: {
          id: String(result.admin._id),
          firstName: result.admin.firstName,
          lastName: result.admin.lastName,
          email: result.admin.email,
          role: result.admin.role,
        },
      },
    });
  } catch (err) {
    const mongoErr = err as { code?: number; keyPattern?: Record<string, unknown> };
    if (mongoErr?.code === 11000 && mongoErr.keyPattern?.email) {
      throw new AppError(409, GENERIC_EMAIL_CONFLICT_MSG);
    }
    throw err;
  } finally {
    await session.endSession();
  }
});

export const listSchools = asyncHandler(async (_req: Request, res: Response) => {
  const schools = await School.find().sort({ createdAt: -1 }).lean();
  const enriched = await attachAdminsToSchools(schools);
  res.json({ success: true, count: enriched.length, data: { schools: enriched } });
});

export const updateSchool = asyncHandler(async (req: Request, res: Response) => {
  const input = req.body as z.infer<typeof updateSchoolSchema>;
  const school = await School.findById(toObjectId(req.params.id, 'school'));
  if (!school) throw new AppError(404, 'School not found');

  if (input.levelsOffered !== undefined) {
    const removedSchoolLevels = school.levelsOffered.filter((l) => !input.levelsOffered!.includes(l));
    if (removedSchoolLevels.length > 0) {
      const removedCurriculumLevels = removedSchoolLevels.flatMap(
        (l) => SCHOOL_LEVEL_TO_CURRICULUM_LEVELS[l],
      );
      const [gradeCount, learningAreaCount] = await Promise.all([
        Grade.countDocuments({ schoolId: school._id, level: { $in: removedCurriculumLevels } }),
        LearningArea.countDocuments({ schoolId: school._id, level: { $in: removedCurriculumLevels } }),
      ]);
      if (gradeCount > 0 || learningAreaCount > 0) {
        const parts: string[] = [];
        if (gradeCount > 0) parts.push(`${gradeCount} grade${gradeCount === 1 ? '' : 's'}`);
        if (learningAreaCount > 0) {
          parts.push(`${learningAreaCount} learning area${learningAreaCount === 1 ? '' : 's'}`);
        }
        throw new AppError(
          409,
          `Cannot remove ${removedSchoolLevels.join(', ')} because the school already has ${parts.join(' and ')} configured for that level.`,
        );
      }
    }
    school.levelsOffered = input.levelsOffered;
  }

  if (input.name !== undefined) school.name = input.name;
  for (const field of ['email', 'phone', 'address', 'logoUrl'] as const) {
    if (input[field] !== undefined) {
      school.set(field, input[field] ?? undefined);
    }
  }

  await school.save();
  const [enriched] = await attachAdminsToSchools([school.toJSON()]);

  res.json({
    success: true,
    message: 'School updated successfully',
    data: { school: enriched },
  });
});

export const updateSchoolStatus = asyncHandler(async (req: Request, res: Response) => {
  const input = req.body as z.infer<typeof updateSchoolStatusSchema>;
  const school = await School.findById(toObjectId(req.params.id, 'school'));
  if (!school) throw new AppError(404, 'School not found');

  if (input.subscriptionStatus === 'SUSPENDED') {
    school.subscriptionStatus = 'SUSPENDED';
    school.isActive = input.isActive ?? false;
    school.suspendedAt = new Date();
    school.suspensionReason = input.suspensionReason?.trim() || null;
  } else if (input.subscriptionStatus === 'ACTIVE' || input.subscriptionStatus === 'TRIAL') {
    school.subscriptionStatus = input.subscriptionStatus;
    school.isActive = input.isActive ?? true;
    if (school.isActive) {
      school.suspendedAt = null;
      school.suspensionReason = null;
    } else {
      school.suspendedAt = school.suspendedAt ?? new Date();
      school.suspensionReason = input.suspensionReason?.trim() || school.suspensionReason || null;
    }
  } else {
    school.isActive = input.isActive!;
    if (!school.isActive) {
      school.suspendedAt = school.suspendedAt ?? new Date();
      if (input.suspensionReason !== undefined) {
        school.suspensionReason = input.suspensionReason?.trim() || null;
      }
    } else {
      if (school.subscriptionStatus === 'SUSPENDED') {
        school.subscriptionStatus = 'ACTIVE';
      }
      school.suspendedAt = null;
      school.suspensionReason = null;
    }
  }

  await school.save();
  const [enriched] = await attachAdminsToSchools([school.toJSON()]);

  const message =
    !school.isActive || school.subscriptionStatus === 'SUSPENDED'
      ? 'School suspended successfully'
      : school.subscriptionStatus === 'ACTIVE'
        ? 'School activated successfully'
        : 'School status updated successfully';

  res.json({
    success: true,
    message,
    data: { school: enriched },
  });
});

export const resetSchoolAdminPassword = asyncHandler(async (req: Request, res: Response) => {
  const input = req.body as z.infer<typeof resetAdminPasswordSchema>;
  const schoolId = toObjectId(req.params.id, 'school');
  const adminUserId = toObjectId(req.params.userId, 'admin user');

  const school = await School.findById(schoolId).select('_id name').lean();
  if (!school) throw new AppError(404, 'School not found');

  const temporaryPassword = input.password ?? generateTemporaryPassword(12);
  const passwordHash = await bcrypt.hash(temporaryPassword, 12);

  const updatedAdmin = await User.findOneAndUpdate(
    { _id: adminUserId, schoolId: school._id, role: 'SCHOOL_ADMIN' },
    {
      $set: { passwordHash, mustChangePassword: true },
      $inc: { tokenVersion: 1 },
    },
    { new: true },
  )
    .select('_id firstName lastName email')
    .lean();

  if (!updatedAdmin) {
    throw new AppError(404, 'School Admin not found for this school');
  }

  res.json({
    success: true,
    message: 'School Admin password reset successfully',
    data: {
      temporaryPassword,
      admin: {
        _id: String(updatedAdmin._id),
        firstName: updatedAdmin.firstName,
        lastName: updatedAdmin.lastName,
        email: updatedAdmin.email,
      },
    },
  });
});
