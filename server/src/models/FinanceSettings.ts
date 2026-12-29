import { Schema, model, Types } from 'mongoose';
import { PAYMENT_ACCOUNT_TYPES, PaymentAccountType } from '../constants';

export const DEFAULT_CONFIRMATION_INSTRUCTIONS =
  "After paying via M-Pesa or Bank, forward the confirmation SMS or deposit slip to our Accounts Office with your child's name and Admission Number. Your balance will be updated within 24 hours.";

export interface IPaymentAccount {
  _id?: Types.ObjectId;
  type: PaymentAccountType;
  label: string;
  bankOrProvider: string;
  accountNumber: string;
  accountName?: string;
  branch?: string;
  referenceFormat?: string;
  isActive: boolean;
}

export interface IConfirmationContact {
  officeName: string;
  phone?: string;
  whatsapp?: string;
  email?: string;
  officeHours?: string;
  instructions: string;
}

export interface IFinanceSettings {
  schoolId: Types.ObjectId;
  onlinePaymentsEnabled: boolean;
  paymentAccounts: IPaymentAccount[];
  confirmationContact: IConfirmationContact;
  createdAt: Date;
  updatedAt: Date;
}

const paymentAccountSchema = new Schema<IPaymentAccount>({
  type: { type: String, enum: PAYMENT_ACCOUNT_TYPES, required: true },
  label: { type: String, required: true, trim: true },
  bankOrProvider: { type: String, required: true, trim: true },
  accountNumber: { type: String, required: true, trim: true },
  accountName: { type: String, trim: true },
  branch: { type: String, trim: true },
  referenceFormat: { type: String, trim: true },
  isActive: { type: Boolean, default: true },
});

const confirmationContactSchema = new Schema<IConfirmationContact>(
  {
    officeName: { type: String, default: 'Accounts / Bursar Office', trim: true },
    phone: { type: String, trim: true },
    whatsapp: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    officeHours: { type: String, trim: true },
    instructions: { type: String, default: DEFAULT_CONFIRMATION_INSTRUCTIONS, trim: true },
  },
  { _id: false },
);

const financeSettingsSchema = new Schema<IFinanceSettings>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, unique: true },
    onlinePaymentsEnabled: { type: Boolean, default: false },
    paymentAccounts: { type: [paymentAccountSchema], default: [] },
    confirmationContact: {
      type: confirmationContactSchema,
      default: () => ({
        officeName: 'Accounts / Bursar Office',
        instructions: DEFAULT_CONFIRMATION_INSTRUCTIONS,
      }),
    },
  },
  { timestamps: true },
);

export const FinanceSettings = model<IFinanceSettings>('FinanceSettings', financeSettingsSchema);
