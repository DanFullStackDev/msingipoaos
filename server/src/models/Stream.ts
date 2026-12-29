import { Schema, model, Types } from 'mongoose';

export interface IStream {
  schoolId: Types.ObjectId;
  gradeId: Types.ObjectId;
  name: string;
  classTeacherId?: Types.ObjectId | null;
  capacity: number;
  createdAt: Date;
  updatedAt: Date;
}

const streamSchema = new Schema<IStream>(
  {
    schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    gradeId: { type: Schema.Types.ObjectId, ref: 'Grade', required: true },
    name: { type: String, required: true, trim: true },
    classTeacherId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    capacity: { type: Number, default: 40, min: 1 },
  },
  { timestamps: true },
);

// Stream names are unique within a grade (case-insensitive: "North" == "north").
streamSchema.index(
  { schoolId: 1, gradeId: 1, name: 1 },
  { unique: true, collation: { locale: 'en', strength: 2 } },
);
streamSchema.index({ schoolId: 1, classTeacherId: 1 });

export const Stream = model<IStream>('Stream', streamSchema);
