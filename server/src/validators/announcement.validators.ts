import { z } from 'zod';
import { ANNOUNCEMENT_AUDIENCES, ANNOUNCEMENT_LEVELS } from '../constants';

export const createAnnouncementSchema = z.object({
  title: z
    .string({ error: 'Title is required' })
    .trim()
    .min(2, 'Title must be at least 2 characters')
    .max(140, 'Title is too long'),
  body: z
    .string({ error: 'Message body is required' })
    .trim()
    .min(2, 'Message body is required')
    .max(3000, 'Message body is too long'),
  audience: z.enum(ANNOUNCEMENT_AUDIENCES).default('ALL'),
  targetLevel: z.enum(ANNOUNCEMENT_LEVELS).default('ALL'),
  isPinned: z.boolean().default(false),
});
