import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { User } from '../models/User';
import { School } from '../models/School';
import { AppError, asyncHandler } from '../utils/http';
import { signToken } from '../utils/jwt';

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});

// Pre-computed hash so response time doesn't reveal whether an email exists.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

function publicUser(u: {
  _id: unknown;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  role: string;
  schoolId: unknown;
  lastLogin?: Date | null;
}) {
  return {
    id: String(u._id),
    firstName: u.firstName,
    lastName: u.lastName,
    email: u.email,
    phone: u.phone ?? null,
    role: u.role,
    schoolId: u.schoolId ? String(u.schoolId) : null,
    lastLogin: u.lastLogin ?? null,
  };
}

function publicSchool(s: {
  _id: unknown;
  name: string;
  slug: string;
  code: string;
  logoUrl?: string | null;
  levelsOffered: string[];
  subscriptionStatus: string;
}) {
  return {
    id: String(s._id),
    name: s.name,
    slug: s.slug,
    code: s.code,
    logoUrl: s.logoUrl ?? null,
    levelsOffered: s.levelsOffered,
    subscriptionStatus: s.subscriptionStatus,
  };
}

export const login = asyncHandler(async (req: Request, res: Response) => {
  const { email, password } = req.body as z.infer<typeof loginSchema>;

  const user = await User.findOne({ email }).select('+passwordHash');
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !ok) throw new AppError(401, 'Invalid email or password');
  if (!user.isActive) throw new AppError(403, 'Your account has been deactivated');

  let school = null;
  if (user.schoolId) {
    school = await School.findById(user.schoolId).lean();
    if (!school) throw new AppError(403, 'School not found');
    if (!school.isActive || school.subscriptionStatus === 'SUSPENDED') {
      throw new AppError(403, 'This school account is inactive or suspended');
    }
  }

  user.lastLogin = new Date();
  await user.save();

  const token = signToken({
    userId: String(user._id),
    role: user.role,
    schoolId: user.schoolId ? String(user.schoolId) : null,
  });

  res.json({
    success: true,
    data: { token, user: publicUser(user), school: school ? publicSchool(school) : null },
  });
});

export const me = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findById(req.user!.userId).lean();
  if (!user) throw new AppError(404, 'User not found');

  let school = null;
  if (user.schoolId) {
    const s = await School.findById(user.schoolId).lean();
    school = s ? publicSchool(s) : null;
  }
  res.json({ success: true, data: { user: publicUser(user), school } });
});
