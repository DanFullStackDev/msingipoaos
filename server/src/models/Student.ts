import { Schema, model, Types } from 'mongoose';
import {
  BOARDING_STATUSES,
  BoardingStatus,
  GENDERS,
  Gender,
  GUARDIAN_RELATIONSHIPS,
  GuardianRelationship,
  STUDENT_STATUSES,
  StudentStatus,
} from '../constants';

export interface IStudentGuardian {
  parentUserId: Types.ObjectId;
  relationship: GuardianRelationship;
  isPrimary: boolean;
}

export interface IStudent {
  schoolId: Types.ObjectId;
  admissionNumber: string;
  upi?: string;
  birthCertificateNumber?: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  gender: Gender;
  dateOfBirth: Date;
  photoUrl?: string;
  currentGradeId: Types.ObjectId;
  currentStreamId: Types.ObjectId;
  admissionDate: Date;
  boardingStatus: BoardingStatus;
  medicalNotes?: string;
  status: StudentStatus;
  guardians: IStudentGuardian[];
  createdAt: Date;
  updatedAt: Date;
}

const guardianSchema = new Schema<IStudentGuardian>(
  {
    parentUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    relationship: { type: String, enum: GUARDIAN_RELATIONSHIPS, required: true },
    isPrimary: { type: Boolean, default: false },
  },
  { _id: false },
);

const studentSchema = new Schema<IStudent>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    admissionNumber: { type: String, required: true, trim: true, uppercase: true },
    upi: { type: String, trim: true, uppercase: true },
    birthCertificateNumber: { type: String, trim: true },
    firstName: { type: String, required: true, trim: true },
    middleName: { type: String, trim: true },
    lastName: { type: String, required: true, trim: true },
    gender: { type: String, enum: GENDERS, required: true },
    dateOfBirth: { type: Date, required: true },
    photoUrl: { type: String, trim: true },
    currentGradeId: { type: Schema.Types.ObjectId, ref: 'Grade', required: true },
    currentStreamId: { type: Schema.Types.ObjectId, ref: 'Stream', required: true },
    admissionDate: { type: Date, default: Date.now },
    boardingStatus: { type: String, enum: BOARDING_STATUSES, default: 'DAY' },
    medicalNotes: { type: String, trim: true },
    status: { type: String, enum: STUDENT_STATUSES, default: 'ACTIVE' },
    guardians: { type: [guardianSchema], default: [] },
  },
  { timestamps: true },
);

studentSchema.index({ schoolId: 1, admissionNumber: 1 }, { unique: true });
// Partial filter ensures multiple students in the same school may omit UPI without duplicate-key collisions.
studentSchema.index(
  { schoolId: 1, upi: 1 },
  { unique: true, partialFilterExpression: { upi: { $type: 'string' } } },
);
studentSchema.index({ schoolId: 1, currentGradeId: 1, currentStreamId: 1 });
studentSchema.index({ schoolId: 1, currentStreamId: 1, status: 1 });
studentSchema.index({ schoolId: 1, 'guardians.parentUserId': 1 });

export const Student = model<IStudent>('Student', studentSchema);
