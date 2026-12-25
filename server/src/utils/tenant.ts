import { Request } from 'express';
import { Types } from 'mongoose';
import { AppError } from './http';

/**
 * The tenant id for the current request. ALWAYS sourced from the verified JWT
 * (req.user, set by `protect`) — never from body, params or query.
 */
export function getSchoolId(req: Request): Types.ObjectId {
  const id = req.user?.schoolId;
  if (!id || !Types.ObjectId.isValid(id)) {
    throw new AppError(403, 'This route requires a school (tenant) context');
  }
  return new Types.ObjectId(id);
}

export function toObjectId(value: unknown, label = 'id'): Types.ObjectId {
  if (typeof value !== 'string' || !Types.ObjectId.isValid(value) || String(new Types.ObjectId(value)) !== value) {
    throw new AppError(400, `Invalid ${label}`);
  }
  return new Types.ObjectId(value);
}
