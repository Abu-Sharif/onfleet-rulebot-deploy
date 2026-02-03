import mongoose, { Document, Schema } from "mongoose";

export interface IOrganization extends Document {
  name: string;
  hubId: string;
  enabledProviders: string[];
}

const organizationSchema = new Schema<IOrganization>(
  {
    name: { type: String, required: true },
    hubId: { type: String, required: true },
    enabledProviders: {
      type: [String],
      default: [],
      validate: {
        validator: (v: string[]) =>
          v.every((p) => ["doordash", "uber"].includes(p.toLowerCase())),
        message: "enabledProviders must be doordash and/or uber",
      },
    },
  },
  { timestamps: true }
);

export const Organization = mongoose.model<IOrganization>(
  "Organization",
  organizationSchema
);
