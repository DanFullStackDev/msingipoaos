import { Schema, model, Types } from 'mongoose';
import { CBE_RUBRICS, CbeRubric, TERM_NAMES, TermName } from '../constants';

export interface IPortfolioItem {
  schoolId: Types.ObjectId;
  studentId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  termName: TermName;
  learningAreaId: Types.ObjectId;
  strandName?: string;
  title: string;
  description?: string;
  evidenceUrl?: string;
  rubric?: CbeRubric;
  uploadedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const portfolioItemSchema = new Schema<IPortfolioItem>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    academicYearId: { type: Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
    termName: { type: String, enum: TERM_NAMES, required: true },
    learningAreaId: { type: Schema.Types.ObjectId, ref: 'LearningArea', required: true },
    strandName: { type: String, trim: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    evidenceUrl: {
      type: String,
      trim: true,
      validate: {
        validator: (v?: string) => !v || /^https?:\/\//i.test(v),
        message: 'Evidence URL must start with http:// or https://',
      },
    },
    rubric: { type: String, enum: CBE_RUBRICS },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

portfolioItemSchema.index({ schoolId: 1, studentId: 1, academicYearId: 1, termName: 1 });
portfolioItemSchema.index({ schoolId: 1, academicYearId: 1, termName: 1, learningAreaId: 1, createdAt: -1 });
portfolioItemSchema.index({ schoolId: 1, createdAt: -1 });

export const PortfolioItem = model<IPortfolioItem>('PortfolioItem', portfolioItemSchema);
