import crypto from 'node:crypto';
import jwt, { SignOptions } from 'jsonwebtoken';
import { env } from '../config/env';
import { Role, ROLES } from '../constants';

export interface JwtPayload {
  userId: string;
  role: Role;
  schoolId: string | null;
  tokenVersion: number;
}

type InternalTokenPayload = JwtPayload & { tokenType: 'access' | 'refresh' };

const getRefreshSecret = () =>
  env.JWT_REFRESH_SECRET ??
  crypto.createHmac('sha256', env.JWT_SECRET).update('msingipoaos-refresh-v1').digest('hex');

function parseVerifiedPayload(
  raw: unknown,
  expectedType: 'access' | 'refresh',
): JwtPayload {
  const decoded = raw as Partial<InternalTokenPayload>;
  if (
    !decoded ||
    decoded.tokenType !== expectedType ||
    !decoded.userId ||
    !decoded.role ||
    !ROLES.includes(decoded.role) ||
    decoded.schoolId === undefined ||
    typeof decoded.tokenVersion !== 'number'
  ) {
    throw new jwt.JsonWebTokenError('Malformed token payload');
  }
  return {
    userId: decoded.userId,
    role: decoded.role,
    schoolId: decoded.schoolId,
    tokenVersion: decoded.tokenVersion,
  };
}

export function signAccessToken(payload: JwtPayload): string {
  const body: InternalTokenPayload = { ...payload, tokenType: 'access' };
  return jwt.sign(body, env.JWT_SECRET, {
    expiresIn: env.JWT_ACCESS_EXPIRES_IN as SignOptions['expiresIn'],
  });
}

export function signRefreshToken(payload: JwtPayload): string {
  const body: InternalTokenPayload = { ...payload, tokenType: 'refresh' };
  return jwt.sign(body, getRefreshSecret(), {
    expiresIn: env.JWT_REFRESH_EXPIRES_IN as SignOptions['expiresIn'],
  });
}

export function verifyAccessToken(token: string): JwtPayload {
  const decoded = jwt.verify(token, env.JWT_SECRET);
  return parseVerifiedPayload(decoded, 'access');
}

export function verifyRefreshToken(token: string): JwtPayload {
  const decoded = jwt.verify(token, getRefreshSecret());
  return parseVerifiedPayload(decoded, 'refresh');
}

export const signToken = signAccessToken;
export const verifyToken = verifyAccessToken;
