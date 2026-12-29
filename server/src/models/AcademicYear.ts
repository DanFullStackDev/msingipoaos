import { Schema, model, Types } from 'mongoose';
import { ACADEMIC_YEAR_STATUSES, AcademicYearStatus, TERM_NAMES, TermName } from '../constants';

export interface ITerm {
  name: TermName;
  startDate: Date;
  endDate: Date;
  isCurrent: boolean;
}

export interface IAcademicYear {
  schoolId: Types.ObjectId;
  name: string;
  isCurrent: boolean;
  terms: ITerm[];
  status: AcademicYearStatus;
  createdAt: Date;
  updatedAt: Date;
}

const termSchema = new Schema<ITerm>(
  {
    name: { type: String, enum: TERM_NAMES, required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    isCurrent: { type: Boolean, default: false },
  },
  { _id: false },
);

const academicYearSchema = new Schema<IAcademicYear>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    name: { type: String, required: true, trim: true },
    isCurrent: { type: Boolean, default: false },
    terms: {
      type: [termSchema],
      validate: {
        validator: (v: ITerm[]) =>
          v.length === 3 && TERM_NAMES.every((n) => v.filter((t) => t.name === n).length === 1),
        message: 'An academic year must have exactly Term 1, Term 2 and Term 3',
      },
    },
    status: { type: String, enum: ACADEMIC_YEAR_STATUSES, default: 'ACTIVE' },
  },
  { timestamps: true },
);

// Year name is unique within a school.
academicYearSchema.index({ schoolId: 1, name: 1 }, { unique: true });
// At most ONE current year per school, enforced by the database.
academicYearSchema.index(
  { schoolId: 1 },
  { unique: true, partialFilterExpression: { isCurrent: true }, name: 'one_current_year_per_school' },
);
academicYearSchema.index({ schoolId: 1, status: 1, isCurrent: -1 });

export const AcademicYear = model<IAcademicYear>('AcademicYear', academicYearSchema);
