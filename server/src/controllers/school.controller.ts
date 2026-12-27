import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { z } from 'zod';
import { SCHOOL_LEVELS } from '../constants';
import { School } from '../models/School';
import { User } from '../models/User';
import { AppError, asyncHandler } from '../utils/http';

const optionalString = z
  .string()
  .trim()
  .optional()
  .transform((v) => (v ? v : undefined));

export const createSchoolSchema = z.object({
  name: z.string().trim().min(2, 'School name is required').max(120),
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{3,12}$/, 'Code must be 3-12 characters (letters, numbers, - or _)'),
  email: z.string().trim().toLowerCase().email().optional().or(z.literal('').transform(() => undefined)),
  phone: optionalString,
  address: optionalString,
  logoUrl: optionalString,
  levelsOffered: z.array(z.enum(SCHOOL_LEVELS)).min(1, 'Select at least one level').transform((l) => [...new Set(l)]),
  admin: z.object({
    firstName: z.string().trim().min(1, 'First name is required'),
    lastName: z.string().trim().min(1, 'Last name is required'),
    email: z.string().trim().toLowerCase().email('Enter a valid admin email'),
    phone: optionalString,
    password: z.string().min(8, 'Password must be at least 8 characters'),
  }),
});

const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);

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
  if (adminEmailTaken) throw new AppError(409, 'A user with this admin email already exists');
  const slug = slugTaken ? `${baseSlug}-${input.code.toLowerCase()}` : baseSlug;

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

    res.status(201).json({
      success: true,
      message: 'School onboarded successfully',
      data: {
        school: result.school.toJSON(),
        admin: {
          id: String(result.admin._id),
          firstName: result.admin.firstName,
          lastName: result.admin.lastName,
          email: result.admin.email,
          role: result.admin.role,
        },
      },
    });
  } finally {
    await session.endSession();
  }
});

export const listSchools = asyncHandler(async (_req: Request, res: Response) => {
  const schools = await School.find().sort({ createdAt: -1 }).lean();
  res.json({ success: true, count: schools.length, data: { schools } });
});
