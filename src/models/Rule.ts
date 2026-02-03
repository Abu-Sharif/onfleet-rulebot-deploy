import mongoose, { Document, Schema } from "mongoose";

export type RuleType = "provider_selection" | "quote_evaluation";

export interface IRule extends Document {
  name: string;
  description?: string;
  ruleType: RuleType;
  condition: Record<string, unknown>; // JSONLogic object
  action: Record<string, unknown>; // e.g. { provider: "doordash" }
  enabled: boolean;
  orgId: mongoose.Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const ruleSchema = new Schema<IRule>(
  {
    name: { type: String, required: true },
    description: { type: String },
    ruleType: {
      type: String,
      required: true,
      enum: ["provider_selection", "quote_evaluation"],
    },
    condition: { type: Schema.Types.Mixed, required: true },
    action: { type: Schema.Types.Mixed, required: true },
    enabled: { type: Boolean, default: true },
    orgId: {
      type: Schema.Types.ObjectId,
      ref: "Organization",
      required: true,
    },
  },
  { timestamps: true }
);

ruleSchema.index({ orgId: 1, enabled: 1 });

export const Rule = mongoose.model<IRule>("Rule", ruleSchema);
