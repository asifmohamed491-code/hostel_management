// The ONE hostel-wide food menu. Deliberately no block, room or student field.
//  - scope "weekly": day is the weekday "1" (Monday) to "7" (Sunday); repeats every week
//  - scope "date":   day is "YYYY-MM-DD"; replaces that meal on that date only
import { Schema, Types, model, models, type Model } from "mongoose";

export interface IFoodMenuItem {
  _id: Types.ObjectId;
  name: string;
  description: string;
  version: number;
}

export interface IFoodMenu {
  scope: "weekly" | "date";
  day: string;
  meal: "breakfast" | "lunch" | "dinner";
  startTime: string;
  endTime: string;
  items: IFoodMenuItem[];
  /** Bumped on every write; guards against lost concurrent updates. */
  revision: number;
  updatedBy?: Types.ObjectId;
}

const foodMenuSchema = new Schema<IFoodMenu>(
  {
    scope: { type: String, enum: ["weekly", "date"], required: true },
    day: { type: String, required: true },
    meal: { type: String, enum: ["breakfast", "lunch", "dinner"], required: true },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    items: [
      {
        name: { type: String, required: true, trim: true, maxlength: 60 },
        description: { type: String, trim: true, default: "", maxlength: 160 },
        version: { type: Number, default: 1 },
      },
    ],
    revision: { type: Number, default: 0 },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

foodMenuSchema.index({ scope: 1, day: 1, meal: 1 }, { unique: true });

export const FoodMenu: Model<IFoodMenu> =
  (models.FoodMenu as Model<IFoodMenu>) || model<IFoodMenu>("FoodMenu", foodMenuSchema);
