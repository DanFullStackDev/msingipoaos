import { Schema, model, Types } from 'mongoose';
import { CURRICULUM_LEVELS, CurriculumLevel, GRADE_NAMES } from '../constants';

export interface IGrade {
  schoolId: Types.ObjectId;
  name: string;
  /** 1 (PP1) … 11 (Grade 9) */
  order: number;
  level: CurriculumLevel;
  createdAt: Date;
  updatedAt: Date;
}

const gradeSchema = new Schema<IGrade>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    name: { type: String, enum: GRADE_NAMES, required: true, trim: true },
    order: { type: Number, required: true, min: 1, max: 11 },
    level: { type: String, enum: CURRICULUM_LEVELS, required: true },
  },
  { timestamps: true },
);

gradeSchema.index({ schoolId: 1, name: 1 }, { unique: true });
gradeSchema.index({ schoolId: 1, order: 1 }, { unique: true });

export const Grade = model<IGrade>('Grade', gradeSchema);
