import { ClientSession, Schema, model, Types } from 'mongoose';

interface ICounter {
  schoolId: Types.ObjectId;
  key: string;
  seq: number;
}

const counterSchema = new Schema<ICounter>({
  schoolId: { type: Schema.Types.ObjectId, ref: 'School', required: true, index: true },
  key: { type: String, required: true, trim: true },
  seq: { type: Number, default: 0 },
});

counterSchema.index({ schoolId: 1, key: 1 }, { unique: true });

export const Counter = model<ICounter>('Counter', counterSchema);

/**
 * Atomically reserves `count` sequential integers for `(schoolId, key)`.
 * Returns the FIRST integer in the reserved range.
 */
export async function nextSequence(
  schoolId: Types.ObjectId,
  key: string,
  count = 1,
  session?: ClientSession,
): Promise<number> {
  const doc = await Counter.findOneAndUpdate(
    { schoolId, key },
    { $inc: { seq: count } },
    { upsert: true, returnDocument: 'after', session },
  ).lean();
  const end = doc?.seq ?? count;
  return end - count + 1;
}
