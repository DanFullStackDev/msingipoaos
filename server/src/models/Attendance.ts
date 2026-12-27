import { Schema, model, Types } from 'mongoose';
import {
  ATTENDANCE_SESSIONS,
  AttendanceSession,
  ATTENDANCE_STATUSES,
  AttendanceStatus,
  TERM_NAMES,
  TermName,
} from '../constants';

export interface IAttendance {
  schoolId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  termName: TermName;
  gradeId: Types.ObjectId;
  streamId: Types.ObjectId;
  studentId: Types.ObjectId;
  /** Normalized YYYY-MM-DD string to avoid timezone drift. */
  date: string;
  session: AttendanceSession;
  /** Required when session === 'LESSON'; null when session === 'DAILY'. */
  learningAreaId: Types.ObjectId | null;
  status: AttendanceStatus;
  remark?: string;
  markedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const attendanceSchema = new Schema<IAttendance>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    academicYearId: { type: Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
    termName: { type: String, enum: TERM_NAMES, required: true },
    gradeId: { type: Schema.Types.ObjectId, ref: 'Grade', required: true },
    streamId: { type: Schema.Types.ObjectId, ref: 'Stream', required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    date: { type: String, required: true, trim: true, index: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    session: { type: String, enum: ATTENDANCE_SESSIONS, default: 'DAILY' },
    learningAreaId: { type: Schema.Types.ObjectId, ref: 'LearningArea', default: null },
    status: { type: String, enum: ATTENDANCE_STATUSES, required: true },
    remark: { type: String, trim: true },
    markedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true },
);

attendanceSchema.pre('validate', function () {
  if (this.session === 'LESSON' && !this.learningAreaId) {
    this.invalidate('learningAreaId', 'learningAreaId is required for LESSON attendance');
  }
  if (this.session === 'DAILY') {
    this.learningAreaId = null;
  }
});

attendanceSchema.index(
  { schoolId: 1, studentId: 1, date: 1, session: 1, learningAreaId: 1 },
  { unique: true },
);
attendanceSchema.index({ schoolId: 1, streamId: 1, date: 1, session: 1 });
attendanceSchema.index({ schoolId: 1, date: 1, session: 1, status: 1 });

export const Attendance = model<IAttendance>('Attendance', attendanceSchema);
