import { Schema, model, Types } from 'mongoose';
import {
  CURRICULUM_LEVELS,
  CurriculumLevel,
  FEE_BOARDING_SCOPES,
  FeeBoardingScope,
  TERM_NAMES,
  TermName,
} from '../constants';

export interface IFeeItem {
  name: string;
  amount: number;
  isOptional: boolean;
}

export interface IFeeStructure {
  schoolId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  termName: TermName;
  level: CurriculumLevel;
  gradeId?: Types.ObjectId | null;
  boardingStatus: FeeBoardingScope;
  items: IFeeItem[];
  totalMandatoryAmount: number;
  createdAt: Date;
  updatedAt: Date;
}

const feeItemSchema = new Schema<IFeeItem>(
  {
    name: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0 },
    isOptional: { type: Boolean, default: false },
  },
  { _id: false },
);

const feeStructureSchema = new Schema<IFeeStructure>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    academicYearId: { type: Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
    termName: { type: String, enum: TERM_NAMES, required: true },
    level: { type: String, enum: CURRICULUM_LEVELS, required: true },
    gradeId: { type: Schema.Types.ObjectId, ref: 'Grade', default: null },
    boardingStatus: { type: String, enum: FEE_BOARDING_SCOPES, default: 'ALL' },
    items: {
      type: [feeItemSchema],
      validate: {
        validator: (v: IFeeItem[]) => Array.isArray(v) && v.length > 0,
        message: 'Fee structure must include at least one line item',
      },
      required: true,
    },
    totalMandatoryAmount: { type: Number, required: true, min: 0 },
  },
  { timestamps: true },
);

// Auto-compute totalMandatoryAmount from non-optional items.
feeStructureSchema.pre('validate', function () {
  const sum = (this.items ?? []).reduce(
    (acc, item) => (item.isOptional ? acc : acc + (Number(item.amount) || 0)),
    0,
  );
  this.totalMandatoryAmount = Math.round(sum * 100) / 100;
});

feeStructureSchema.index(
  { schoolId: 1, academicYearId: 1, termName: 1, level: 1, gradeId: 1, boardingStatus: 1 },
  { unique: true },
);

export const FeeStructure = model<IFeeStructure>('FeeStructure', feeStructureSchema);
