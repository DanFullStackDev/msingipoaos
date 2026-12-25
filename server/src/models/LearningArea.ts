import { Schema, model, Types } from 'mongoose';
import { CURRICULUM_LEVELS, CurriculumLevel } from '../constants';

export interface IStrand {
  _id: Types.ObjectId;
  name: string;
  subStrands: string[];
}

export interface ILearningArea {
  schoolId: Types.ObjectId;
  name: string;
  code: string;
  level: CurriculumLevel;
  isCore: boolean;
  /** Learning Area → Strand → Sub-strand */
  strands: Types.DocumentArray<IStrand>;
  createdAt: Date;
  updatedAt: Date;
}

const strandSchema = new Schema<IStrand>({
  name: { type: String, required: true, trim: true },
  subStrands: { type: [{ type: String, trim: true }], default: [] },
});

const learningAreaSchema = new Schema<ILearningArea>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true, uppercase: true },
    level: { type: String, enum: CURRICULUM_LEVELS, required: true },
    isCore: { type: Boolean, default: true },
    strands: { type: [strandSchema], default: [] },
  },
  { timestamps: true },
);

// The same subject (e.g. Mathematics) exists at several levels, so uniqueness is per level.
learningAreaSchema.index({ schoolId: 1, level: 1, code: 1 }, { unique: true });
learningAreaSchema.index(
  { schoolId: 1, level: 1, name: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } },
);

export const LearningArea = model<ILearningArea>('LearningArea', learningAreaSchema);
