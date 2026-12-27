import { Schema, model, Types } from 'mongoose';
import { ROLES, Role } from '../constants';

export interface IUser {
  schoolId: Types.ObjectId | null;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  passwordHash: string;
  role: Role;
  isActive: boolean;
  tokenVersion: number;
  mustChangePassword: boolean;
  lastLogin?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const userSchema = new Schema<IUser>(
  {
    // Required for every tenant user; null ONLY for SUPER_ADMIN (enforced below).
    schoolId: {
      type: Schema.Types.ObjectId,
      ref: 'School',
      default: null,
      index: true,
    },
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    phone: { type: String, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, required: true },
    isActive: { type: Boolean, default: true },
    tokenVersion: { type: Number, default: 0 },
    mustChangePassword: { type: Boolean, default: false },
    lastLogin: { type: Date },
  },
  { timestamps: true },
);

// Tenant rule: schoolId is mandatory for every role except SUPER_ADMIN, which must have none.
userSchema.pre('validate', function () {
  if (this.role !== 'SUPER_ADMIN' && !this.schoolId) {
    this.invalidate('schoolId', 'schoolId is required for tenant users');
  }
  if (this.role === 'SUPER_ADMIN' && this.schoolId) {
    this.invalidate('schoolId', 'SUPER_ADMIN must not belong to a school');
  }
});

export const User = model<IUser>('User', userSchema);
