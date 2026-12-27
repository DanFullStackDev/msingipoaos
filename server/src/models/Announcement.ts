import { Schema, model, Types } from 'mongoose';
import {
  ANNOUNCEMENT_AUDIENCES,
  AnnouncementAudience,
  ANNOUNCEMENT_LEVELS,
  AnnouncementTargetLevel,
} from '../constants';

export interface IAnnouncement {
  schoolId: Types.ObjectId;
  title: string;
  body: string;
  audience: AnnouncementAudience;
  targetLevel: AnnouncementTargetLevel;
  createdBy: Types.ObjectId;
  isPinned: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const announcementSchema = new Schema<IAnnouncement>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    title: { type: String, required: true, trim: true },
    body: { type: String, required: true, trim: true },
    audience: { type: String, enum: ANNOUNCEMENT_AUDIENCES, default: 'ALL' },
    targetLevel: { type: String, enum: ANNOUNCEMENT_LEVELS, default: 'ALL' },
    createdBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    isPinned: { type: Boolean, default: false },
  },
  { timestamps: true },
);

announcementSchema.index({ schoolId: 1, isPinned: -1, createdAt: -1 });

export const Announcement = model<IAnnouncement>('Announcement', announcementSchema);
