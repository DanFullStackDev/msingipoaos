import { Request, Response } from 'express';
import { z } from 'zod';
import { Announcement } from '../models/Announcement';
import { Student } from '../models/Student';
import { AppError, asyncHandler } from '../utils/http';
import { getSchoolId, toObjectId } from '../utils/tenant';
import { createAnnouncementSchema } from '../validators/announcement.validators';

export const createAnnouncement = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const input = req.body as z.infer<typeof createAnnouncementSchema>;

  const created = await Announcement.create({
    schoolId,
    title: input.title,
    body: input.body,
    audience: input.audience,
    targetLevel: input.targetLevel,
    isPinned: input.isPinned,
    createdBy: toObjectId(req.user!.userId, 'user'),
  });

  const announcement = await Announcement.findOne({ _id: created._id, schoolId })
    .populate('createdBy', 'firstName lastName role')
    .lean();

  res.status(201).json({
    success: true,
    message: 'Announcement posted',
    data: { announcement },
  });
});

export const listAnnouncements = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const role = req.user!.role;

  const filter: Record<string, unknown> = { schoolId };

  if (role === 'PARENT') {
    filter.audience = { $in: ['ALL', 'PARENTS'] };
    const children = await Student.find({
      schoolId,
      'guardians.parentUserId': toObjectId(req.user!.userId, 'user'),
    })
      .populate('currentGradeId', 'level')
      .select('currentGradeId')
      .lean();
    const levels = new Set<string>(['ALL']);
    for (const c of children) {
      const g = c.currentGradeId as unknown as { level?: string } | null;
      if (g?.level) levels.add(g.level);
    }
    filter.targetLevel = { $in: [...levels] };
  } else if (role !== 'SCHOOL_ADMIN' && role !== 'DEPUTY_HEAD') {
    filter.audience = { $in: ['ALL', 'STAFF'] };
  }

  const announcements = await Announcement.find(filter)
    .populate('createdBy', 'firstName lastName role')
    .sort({ isPinned: -1, createdAt: -1 })
    .limit(50)
    .lean();

  res.json({ success: true, data: { announcements } });
});

export const deleteAnnouncement = asyncHandler(async (req: Request, res: Response) => {
  const schoolId = getSchoolId(req);
  const result = await Announcement.deleteOne({ _id: toObjectId(req.params.id), schoolId });
  if (result.deletedCount === 0) throw new AppError(404, 'Announcement not found');
  res.json({ success: true, message: 'Announcement deleted' });
});
