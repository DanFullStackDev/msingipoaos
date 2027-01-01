import { Schema, model, InferSchemaType } from 'mongoose';
import { SCHOOL_LEVELS, SUBSCRIPTION_STATUSES } from '../constants';

const schoolSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true },
    email: { type: String, trim: true, lowercase: true },
    phone: { type: String, trim: true },
    address: { type: String, trim: true },
    logoUrl: { type: String, trim: true },
    levelsOffered: {
      type: [{ type: String, enum: SCHOOL_LEVELS }],
      validate: {
        validator: (v: string[]) => Array.isArray(v) && v.length > 0,
        message: 'At least one level must be offered',
      },
      required: true,
    },
    subscriptionStatus: {
      type: String,
      enum: SUBSCRIPTION_STATUSES,
      default: 'TRIAL',
      required: true,
    },
    paystackSubaccountCode: { type: String, trim: true },
    isActive: { type: Boolean, default: true },
    suspensionReason: { type: String, trim: true, default: null },
    suspendedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

export type ISchool = InferSchemaType<typeof schoolSchema>;
export const School = model('School', schoolSchema);
