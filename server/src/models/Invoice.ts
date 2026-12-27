import { Schema, model, Types } from 'mongoose';
import { INVOICE_STATUSES, InvoiceStatus, TERM_NAMES, TermName } from '../constants';

export interface IInvoiceItem {
  name: string;
  amount: number;
}

export interface IInvoice {
  schoolId: Types.ObjectId;
  invoiceNumber: string;
  studentId: Types.ObjectId;
  academicYearId: Types.ObjectId;
  termName: TermName;
  items: IInvoiceItem[];
  totalAmount: number;
  amountPaid: number;
  balance: number;
  status: InvoiceStatus;
  dueDate?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const invoiceItemSchema = new Schema<IInvoiceItem>(
  {
    name: { type: String, required: true, trim: true },
    amount: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const invoiceSchema = new Schema<IInvoice>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    invoiceNumber: { type: String, required: true, trim: true, uppercase: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    academicYearId: { type: Schema.Types.ObjectId, ref: 'AcademicYear', required: true },
    termName: { type: String, enum: TERM_NAMES, required: true },
    items: { type: [invoiceItemSchema], default: [] },
    totalAmount: { type: Number, required: true, min: 0 },
    amountPaid: { type: Number, default: 0, min: 0 },
    balance: { type: Number, required: true, min: 0 },
    status: { type: String, enum: INVOICE_STATUSES, default: 'UNPAID' },
    dueDate: { type: Date },
  },
  { timestamps: true },
);

invoiceSchema.pre('validate', function () {
  if (this.status === 'VOID') {
    this.balance = 0;
  } else {
    this.balance = Math.max(0, Math.round((this.totalAmount - this.amountPaid) * 100) / 100);
  }
});

invoiceSchema.index({ schoolId: 1, invoiceNumber: 1 }, { unique: true });
// Prevent double-billing a learner for the same term (allows re-invoicing if prior invoice was VOID).
invoiceSchema.index(
  { schoolId: 1, studentId: 1, academicYearId: 1, termName: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['UNPAID', 'PARTIAL', 'PAID'] } },
  },
);
invoiceSchema.index({ schoolId: 1, academicYearId: 1, termName: 1, status: 1 });

export const Invoice = model<IInvoice>('Invoice', invoiceSchema);
