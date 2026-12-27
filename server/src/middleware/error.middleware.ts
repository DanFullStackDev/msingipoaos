import { ErrorRequestHandler, RequestHandler, Request, Response, NextFunction } from 'express';
import { ZodError, ZodSchema } from 'zod';
import jwt from 'jsonwebtoken';
import { AppError } from '../utils/http';
import { env } from '../config/env';

export const notFound: RequestHandler = (req, res) => {
  res.status(404).json({ success: false, message: `Route not found: ${req.method} ${req.originalUrl}` });
};

// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      message: err.message,
      ...(err.details !== undefined ? { details: err.details } : {}),
      ...(err.extras ?? {}),
    });
    return;
  }
  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      message: 'Validation failed',
      details: err.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    });
    return;
  }
  if (err instanceof jwt.TokenExpiredError) {
    res.status(401).json({ success: false, message: 'Session expired. Please log in again.' });
    return;
  }
  if (err instanceof jwt.JsonWebTokenError) {
    res.status(401).json({ success: false, message: 'Invalid authentication token' });
    return;
  }
  // Mongo duplicate key
  if (err && typeof err === 'object' && (err as { code?: number }).code === 11000) {
    const fields = Object.keys((err as { keyPattern?: object }).keyPattern ?? {});
    res.status(409).json({
      success: false,
      message: `Duplicate value for: ${fields.join(', ') || 'unique field'}`,
    });
    return;
  }
  if (err && (err as { name?: string }).name === 'ValidationError') {
    res.status(400).json({ success: false, message: (err as Error).message });
    return;
  }

  console.error('Unhandled error:', err);
  res.status(500).json({
    success: false,
    message: env.NODE_ENV === 'production' ? 'Internal server error' : (err as Error)?.message ?? 'Internal server error',
  });
};

/** Validate and replace req.body with the parsed (stripped) Zod result. */
export const validateBody =
  (schema: ZodSchema) => (req: Request, _res: Response, next: NextFunction) => {
    req.body = schema.parse(req.body);
    next();
  };
