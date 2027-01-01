import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { env } from '../config/env';
import { User } from '../models/User';
import { School } from '../models/School';
import { SCHOOL_SUSPENDED_MSG } from '../middleware/auth.middleware';
import { AppError, asyncHandler } from '../utils/http';
import { signAccessToken, signRefreshToken, verifyRefreshToken } from '../utils/jwt';

const REFRESH_COOKIE_NAME = 'msingipoaos_refresh';
const DEFAULT_REFRESH_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email'),
  password: z.string().min(1, 'Password is required'),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required'),
  newPassword: z
    .string()
    .min(8, 'New password must be at least 8 characters')
    .max(128, 'New password is too long'),
});

// Pre-computed hash so response time doesn't reveal whether an email exists.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

function parseDurationMs(spec: string, fallbackMs: number): number {
  const match = spec.trim().match(/^(\d+)\s*([smhd])$/i);
  if (!match) return fallbackMs;
  const value = Number(match[1]);
  const unit = match[2].toLowerCase();
  const multiplier =
    unit === 's' ? 1000 : unit === 'm' ? 60_000 : unit === 'h' ? 3_600_000 : 86_400_000;
  return value * multiplier;
}

const refreshCookieOptions = () => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: env.NODE_ENV === 'production',
  path: '/api/v1/auth',
});

function setRefreshCookie(res: Response, refreshToken: string) {
  res.cookie(REFRESH_COOKIE_NAME, refreshToken, {
    ...refreshCookieOptions(),
    maxAge: parseDurationMs(env.JWT_REFRESH_EXPIRES_IN, DEFAULT_REFRESH_MAX_AGE_MS),
  });
}

function clearRefreshCookie(res: Response) {
  res.clearCookie(REFRESH_COOKIE_NAME, refreshCookieOptions());
}

function issueSessionTokens(
  res: Response,
  user: {
    _id: unknown;
    role: 'SUPER_ADMIN' | 'SCHOOL_ADMIN' | 'DEPUTY_HEAD' | 'BURSAR' | 'CLASS_TEACHER' | 'SUBJECT_TEACHER' | 'PARENT';
    schoolId: unknown;
    tokenVersion?: number | null;
  },
): string {
  const payload = {
    userId: String(user._id),
    role: user.role,
    schoolId: user.schoolId ? String(user.schoolId) : null,
    tokenVersion: user.tokenVersion ?? 0,
  };
  const accessToken = signAccessToken(payload);
  const refreshToken = signRefreshToken(payload);
  setRefreshCookie(res, refreshToken);
  return accessToken;
}

function publicUser(u: {
  _id: unknown;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string | null;
  role: string;
  schoolId: unknown;
  mustChangePassword?: boolean | null;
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
    mustChangePassword: Boolean(u.mustChangePassword),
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
    if (!school || !school.isActive || school.subscriptionStatus === 'SUSPENDED') {
      throw new AppError(403, SCHOOL_SUSPENDED_MSG, undefined, {
        code: 'SCHOOL_SUSPENDED',
        suspensionReason: school?.suspensionReason ?? null,
      });
    }
  }

  user.lastLogin = new Date();
  await user.save();

  const token = issueSessionTokens(res, user);

  res.json({
    success: true,
    data: { token, user: publicUser(user), school: school ? publicSchool(school) : null },
  });
});

export const refresh = asyncHandler(async (req: Request, res: Response) => {
  const cookieToken = req.cookies?.[REFRESH_COOKIE_NAME];
  if (!cookieToken || typeof cookieToken !== 'string') {
    throw new AppError(401, 'Refresh token missing');
  }

  let payload;
  try {
    payload = verifyRefreshToken(cookieToken);
  } catch {
    clearRefreshCookie(res);
    throw new AppError(401, 'Invalid or expired refresh token');
  }

  const user = await User.findById(payload.userId).lean();
  if (!user || !user.isActive) {
    clearRefreshCookie(res);
    throw new AppError(401, 'Account not found or deactivated');
  }

  const dbSchoolId = user.schoolId ? String(user.schoolId) : null;
  if (
    user.role !== payload.role ||
    dbSchoolId !== payload.schoolId ||
    (user.tokenVersion ?? 0) !== payload.tokenVersion
  ) {
    clearRefreshCookie(res);
    throw new AppError(401, 'Session is out of date. Please log in again.');
  }

  let school = null;
  if (user.schoolId) {
    school = await School.findById(user.schoolId).lean();
    if (!school || !school.isActive || school.subscriptionStatus === 'SUSPENDED') {
      clearRefreshCookie(res);
      throw new AppError(401, SCHOOL_SUSPENDED_MSG, undefined, {
        code: 'SCHOOL_SUSPENDED',
        suspensionReason: school?.suspensionReason ?? null,
      });
    }
  }

  const token = issueSessionTokens(res, user);
  res.json({
    success: true,
    data: { token, user: publicUser(user), school: school ? publicSchool(school) : null },
  });
});

export const logout = asyncHandler(async (_req: Request, res: Response) => {
  clearRefreshCookie(res);
  res.json({ success: true, message: 'Logged out successfully' });
});

export const changePassword = asyncHandler(async (req: Request, res: Response) => {
  const { currentPassword, newPassword } = req.body as z.infer<typeof changePasswordSchema>;

  if (currentPassword === newPassword) {
    throw new AppError(400, 'New password must be different from current password');
  }

  const user = await User.findById(req.user!.userId).select('+passwordHash');
  if (!user || !user.isActive) {
    throw new AppError(401, 'Account not found or deactivated');
  }

  const ok = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!ok) throw new AppError(401, 'Current password is incorrect');

  let school = null;
  if (user.schoolId) {
    school = await School.findById(user.schoolId).lean();
    if (!school || !school.isActive || school.subscriptionStatus === 'SUSPENDED') {
      throw new AppError(403, SCHOOL_SUSPENDED_MSG, undefined, {
        code: 'SCHOOL_SUSPENDED',
        suspensionReason: school?.suspensionReason ?? null,
      });
    }
  }

  user.passwordHash = await bcrypt.hash(newPassword, 12);
  user.mustChangePassword = false;
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  await user.save();

  const token = issueSessionTokens(res, user);
  res.json({
    success: true,
    message: 'Password updated successfully',
    data: { token, user: publicUser(user), school: school ? publicSchool(school) : null },
  });
});

export const me = asyncHandler(async (req: Request, res: Response) => {
  const user = await User.findById(req.user!.userId).lean();
  if (!user) throw new AppError(404, 'User not found');

  let school = null;
  if (user.schoolId) {
    const s = await School.findById(user.schoolId).lean();
    if (!s || !s.isActive || s.subscriptionStatus === 'SUSPENDED') {
      throw new AppError(403, SCHOOL_SUSPENDED_MSG, undefined, {
        code: 'SCHOOL_SUSPENDED',
        suspensionReason: s?.suspensionReason ?? null,
      });
    }
    school = publicSchool(s);
  }
  res.json({ success: true, data: { user: publicUser(user), school } });
});
