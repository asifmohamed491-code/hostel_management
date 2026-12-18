// models/Counter.ts — named running numbers (e.g. food feedback IDs), taken
// atomically with $inc so two requests can never get the same number.
import { Schema, model, models, type Model } from "mongoose";

interface ICounter {
  _id: string;
  seq: number;
}

const counterSchema = new Schema<ICounter>({ _id: { type: String, required: true }, seq: { type: Number, default: 0 } });

export const Counter: Model<ICounter> = (models.Counter as Model<ICounter>) || model<ICounter>("Counter", counterSchema);

export async function nextSequence(name: string): Promise<number> {
  const doc = await Counter.findOneAndUpdate({ _id: name }, { $inc: { seq: 1 } }, { new: true, upsert: true }).lean();
  return doc!.seq;
}

export default Counter;
