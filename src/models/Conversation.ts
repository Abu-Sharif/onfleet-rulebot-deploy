import mongoose, { Document, Schema } from "mongoose";

export type ConversationStatus =
  | "drafting"
  | "ready_for_confirmation"
  | "confirmed";

export interface IMessage {
  role: "user" | "assistant";
  content: string;
}

export interface IConversation extends Document {
  orgId: mongoose.Types.ObjectId;
  messages: IMessage[];
  status: ConversationStatus;
  currentRuleDraft?: Record<string, unknown>; // JSONLogic being built
  createdAt: Date;
  updatedAt: Date;
}

const messageSchema = new Schema<IMessage>(
  {
    role: { type: String, required: true, enum: ["user", "assistant"] },
    content: { type: String, required: true },
  },
  { _id: false }
);

const conversationSchema = new Schema<IConversation>(
  {
    orgId: {
      type: Schema.Types.ObjectId,
      ref: "Organization",
      required: true,
    },
    messages: { type: [messageSchema], default: [] },
    status: {
      type: String,
      enum: ["drafting", "ready_for_confirmation", "confirmed"],
      default: "drafting",
    },
    currentRuleDraft: { type: Schema.Types.Mixed },
  },
  { timestamps: true }
);

conversationSchema.index({ orgId: 1 });

export const Conversation = mongoose.model<IConversation>(
  "Conversation",
  conversationSchema
);
