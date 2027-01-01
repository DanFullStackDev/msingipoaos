import { NextFunction, Request, Response } from 'express';
import { Role } from '../constants';
import { School } from '../models/School';
import { User } from '../models/User';
import { AppError, asyncHandler } from '../utils/http';
import { verifyAccessToken } from '../utils/jwt';

/** Verifies the Bearer JWT and attaches req.user. Tenant identity comes ONLY from the token. */
export const protect = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    throw new AppError(401, 'Authentication required');
  }
  const payload = verifyAccessToken(header.slice(7).trim());

  // Make sure the account still exists, is active, and the token claims still match.
  const user = await User.findById(payload.userId)
    .select('role schoolId isActive tokenVersion')
    .lean();
  if (!user || !user.isActive) {
    throw new AppError(401, 'Account not found or deactivated');
  }
  const dbSchoolId = user.schoolId ? String(user.schoolId) : null;
  if (
    user.role !== payload.role ||
    dbSchoolId !== payload.schoolId ||
    (user.tokenVersion ?? 0) !== payload.tokenVersion
  ) {
    throw new AppError(401, 'Session is out of date. Please log in again.');
  }

  req.user = { userId: payload.userId, role: payload.role, schoolId: payload.schoolId };
  next();
});

/** RBAC: allow only the listed roles. Must run after `protect`. */
export const authorize =
  (...roles: Role[]) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new AppError(401, 'Authentication required'));
    if (!roles.includes(req.user.role)) {
      return next(new AppError(403, 'You do not have permission to perform this action'));
    }
    next();
  };

export const SCHOOL_SUSPENDED_MSG =
  'This school account is currently suspended. Contact MsingiPoaOS support.';

/**
 * For school-level routes: requires a JWT-derived schoolId and an active school.
 * Must run after `protect`.
 */
export const requireTenant = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  if (!req.user) throw new AppError(401, 'Authentication required');
  if (!req.user.schoolId) {
    throw new AppError(403, 'This route requires a school (tenant) context');
  }
  const school = await School.findById(req.user.schoolId)
    .select('isActive subscriptionStatus suspensionReason')
    .lean();
  if (!school || !school.isActive || school.subscriptionStatus === 'SUSPENDED') {
    throw new AppError(403, SCHOOL_SUSPENDED_MSG, undefined, {
      code: 'SCHOOL_SUSPENDED',
      suspensionReason: school?.suspensionReason ?? null,
    });
  }
  next();
});
