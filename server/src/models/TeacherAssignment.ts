import { Schema, model, Types } from 'mongoose';

export interface ITeacherAssignment {
  schoolId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  teacherId: Types.ObjectId;
  gradeId: Types.ObjectId;
  streamId: Types.ObjectId;
  learningAreaId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const teacherAssignmentSchema = new Schema<ITeacherAssignment>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    academicYearId: { type: Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
    teacherId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    gradeId: { type: Schema.Types.ObjectId, ref: 'Grade', required: true },
    streamId: { type: Schema.Types.ObjectId, ref: 'Stream', required: true },
    learningAreaId: { type: Schema.Types.ObjectId, ref: 'LearningArea', required: true },
  },
  { timestamps: true },
);

// One teacher owns a given learning area per stream per academic year.
teacherAssignmentSchema.index(
  { schoolId: 1, academicYearId: 1, streamId: 1, learningAreaId: 1 },
  { unique: true },
);
teacherAssignmentSchema.index({ schoolId: 1, academicYearId: 1, teacherId: 1 });

export const TeacherAssignment = model<ITeacherAssignment>('TeacherAssignment', teacherAssignmentSchema);
