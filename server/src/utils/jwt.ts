import jwt, { SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';
import { Role, ROLES } from '../constants';

export interface JwtPayload {
  userId: string;
  role: Role;
  schoolId: string | null;
}

export function signToken(payload: JwtPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, {
    expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
  });
}

export function verifyToken(token: string): JwtPayload {
  const decoded = jwt.verify(token, env.JWT_SECRET) as Partial<JwtPayload>;
  if (
    !decoded.userId ||
    !decoded.role ||
    !ROLES.includes(decoded.role) ||
    decoded.schoolId === undefined
  ) {
    throw new jwt.JsonWebTokenError('Malformed token payload');
  }
  return { userId: decoded.userId, role: decoded.role, schoolId: decoded.schoolId };
}
