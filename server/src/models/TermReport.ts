import { Schema, model, Types } from 'mongoose';
import { TERM_NAMES, TermName } from '../constants';

export interface ITermReport {
  schoolId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  termName: TermName;
  studentId: Types.ObjectId;
  gradeId?: Types.ObjectId | null;
  streamId?: Types.ObjectId | null;
  classTeacherRemark?: string;
  headTeacherRemark?: string;
  nextTermOpensOn?: Date;
  isPublished: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const termReportSchema = new Schema<ITermReport>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    academicYearId: { type: Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
    termName: { type: String, enum: TERM_NAMES, required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true },
    gradeId: { type: Schema.Types.ObjectId, ref: 'Grade', default: null },
    streamId: { type: Schema.Types.ObjectId, ref: 'Stream', default: null },
    classTeacherRemark: { type: String, trim: true },
    headTeacherRemark: { type: String, trim: true },
    nextTermOpensOn: { type: Date },
    isPublished: { type: Boolean, default: false },
  },
  { timestamps: true },
);

termReportSchema.index(
  { schoolId: 1, academicYearId: 1, termName: 1, studentId: 1 },
  { unique: true },
);
termReportSchema.index({ schoolId: 1, studentId: 1, isPublished: 1, updatedAt: -1 });

export const TermReport = model<ITermReport>('TermReport', termReportSchema);
