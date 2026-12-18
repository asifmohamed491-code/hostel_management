// models/FoodFeedback.ts
//
// One student's rating of one meal on one date (unique per student, meal and
// date). The student's name, register number, block and room are copied in at
// submit time so the Warden list stays readable even if the student later moves.
import { Schema, model, models, type Document, type Model, type Types } from "mongoose";

const ratingField = { type: Number, required: true, min: 1, max: 5 };

const actorSchema = new Schema(
  { id: { type: String, required: true }, name: { type: String, required: true }, block: { type: String, default: "" } },
  { _id: false }
);

export interface FeedbackActor {
  id: string;
  name: string;
  block: string;
}

export interface IFoodFeedback extends Document {
  /** Running number shown as FF-0001. */
  seq: number;
  student: Types.ObjectId;
  studentInfo: { name: string; registerNumber: string; block: string; room: string };
  meal: "breakfast" | "lunch" | "dinner";
  /** YYYY-MM-DD in IST. */
  date: string;
  mealStart: string;
  mealEnd: string;
  menuItems: string[];
  ratings: { overall: number; taste: number; quality: number; quantity: number; hygiene: number };
  comment: string;
  status: "pending_review" | "reviewed" | "responded";
  reviewedAt?: Date;
  reviewedBy?: FeedbackActor;
  response?: { text: string; at: Date; by: FeedbackActor };
  createdAt: Date;
  updatedAt: Date;
}

const foodFeedbackSchema = new Schema<IFoodFeedback>(
  {
    seq: { type: Number, required: true, unique: true },
    student: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    studentInfo: {
      name: { type: String, required: true },
      registerNumber: { type: String, default: "" },
      block: { type: String, default: "" },
      room: { type: String, default: "" },
    },
    meal: { type: String, enum: ["breakfast", "lunch", "dinner"], required: true },
    date: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    mealStart: { type: String, default: "" },
    mealEnd: { type: String, default: "" },
    menuItems: { type: [String], default: [] },
    ratings: { overall: ratingField, taste: ratingField, quality: ratingField, quantity: ratingField, hygiene: ratingField },
    comment: { type: String, default: "", maxlength: 500, trim: true },
    status: { type: String, enum: ["pending_review", "reviewed", "responded"], default: "pending_review", index: true },
    reviewedAt: { type: Date },
    reviewedBy: { type: actorSchema },
    response: {
      type: new Schema(
        { text: { type: String, required: true, maxlength: 1000 }, at: { type: Date, required: true }, by: { type: actorSchema, required: true } },
        { _id: false }
      ),
    },
  },
  { timestamps: true }
);

foodFeedbackSchema.index({ student: 1, meal: 1, date: 1 }, { unique: true });
foodFeedbackSchema.index({ date: -1, createdAt: -1 });

export const FoodFeedback: Model<IFoodFeedback> =
  (models.FoodFeedback as Model<IFoodFeedback>) || model<IFoodFeedback>("FoodFeedback", foodFeedbackSchema);

export default FoodFeedback;
