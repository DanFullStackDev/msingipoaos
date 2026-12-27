import { Schema, model, Types } from 'mongoose';
import {
  PAYMENT_METHODS,
  PaymentMethod,
  PAYMENT_STATUSES,
  PaymentStatus,
} from '../constants';

export interface IPayment {
  schoolId: Types.ObjectId;
  receiptNumber: string;
  invoiceId: Types.ObjectId;
  studentId: Types.ObjectId;
  amount: number;
  method: PaymentMethod;
  reference: string;
  status: PaymentStatus;
  paidAt?: Date;
  recordedBy?: Types.ObjectId | null;
  notes?: string;
  reviewReason?: string;
  excessAmount?: number;
  paystackData?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
}

const paymentSchema = new Schema<IPayment>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    receiptNumber: { type: String, required: true, trim: true, uppercase: true },
    invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    amount: { type: Number, required: true, min: 0.01 },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    reference: { type: String, required: true, trim: true },
    status: { type: String, enum: PAYMENT_STATUSES, default: 'PENDING' },
    paidAt: { type: Date },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    notes: { type: String, trim: true },
    reviewReason: { type: String, trim: true },
    excessAmount: { type: Number, min: 0 },
    paystackData: { type: Schema.Types.Mixed },
  },
  { timestamps: true },
);

paymentSchema.index({ schoolId: 1, receiptNumber: 1 }, { unique: true });
paymentSchema.index({ schoolId: 1, reference: 1 }, { unique: true });
paymentSchema.index(
  { reference: 1 },
  {
    unique: true,
    partialFilterExpression: { method: 'PAYSTACK' },
    name: 'unique_paystack_reference_global',
  },
);
paymentSchema.index({ schoolId: 1, status: 1, createdAt: -1 });

export const Payment = model<IPayment>('Payment', paymentSchema);
