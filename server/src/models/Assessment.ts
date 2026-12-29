import { Schema, model, Types } from 'mongoose';
import {
  ASSESSMENT_TYPES,
  AssessmentType,
  CBE_RUBRICS,
  CbeRubric,
  RUBRIC_POINTS,
  TERM_NAMES,
  TermName,
} from '../constants';

export interface IAssessment {
  schoolId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  termName: TermName;
  gradeId: Types.ObjectId;
  streamId: Types.ObjectId;
  studentId: Types.ObjectId;
  learningAreaId: Types.ObjectId;
  assessmentType: AssessmentType;
  strandName: string;
  subStrandName?: string;
  rubric: CbeRubric;
  points: number;
  scorePercentage?: number;
  teacherRemark?: string;
  assessedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const assessmentSchema = new Schema<IAssessment>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    academicYearId: { type: Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
    termName: { type: String, enum: TERM_NAMES, required: true },
    gradeId: { type: Schema.Types.ObjectId, ref: 'Grade', required: true },
    streamId: { type: Schema.Types.ObjectId, ref: 'Stream', required: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    learningAreaId: { type: Schema.Types.ObjectId, ref: 'LearningArea', required: true },
    assessmentType: { type: String, enum: ASSESSMENT_TYPES, default: 'FORMATIVE' },
    // Normalized to '' when omitted so the unique compound index upserts deterministically.
    strandName: { type: String, trim: true, default: '' },
    subStrandName: { type: String, trim: true },
    rubric: { type: String, enum: CBE_RUBRICS, required: true },
    points: { type: Number, required: true, min: 1, max: 4 },
    scorePercentage: { type: Number, min: 0, max: 100 },
    teacherRemark: { type: String, trim: true },
    assessedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

assessmentSchema.pre('validate', function () {
  if (this.rubric && RUBRIC_POINTS[this.rubric] !== undefined) {
    this.points = RUBRIC_POINTS[this.rubric];
  }
  if (this.strandName === undefined || this.strandName === null) {
    this.strandName = '';
  }
});

assessmentSchema.index(
  {
    schoolId: 1,
    academicYearId: 1,
    termName: 1,
    studentId: 1,
    learningAreaId: 1,
    assessmentType: 1,
    strandName: 1,
  },
  { unique: true },
);
assessmentSchema.index({ schoolId: 1, academicYearId: 1, termName: 1, streamId: 1, learningAreaId: 1 });
assessmentSchema.index({ schoolId: 1, academicYearId: 1, termName: 1, gradeId: 1, streamId: 1 });

export const Assessment = model<IAssessment>('Assessment', assessmentSchema);
