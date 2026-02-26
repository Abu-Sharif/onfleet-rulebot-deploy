import { z } from "zod";

export const ruleTypeSchema = z.enum(["provider_selection", "quote_evaluation"]);
export type RuleType = z.infer<typeof ruleTypeSchema>;

export const conversationMessageSchema = z.object({
  role: z.enum(["user", "assistant"]),
  content: z.string().min(1),
});
export type ConversationMessage = z.infer<typeof conversationMessageSchema>;

export const createConversationSchema = z.object({
  orgId: z.string().min(1, "orgId is required"),
});
export type CreateConversationBody = z.infer<typeof createConversationSchema>;

export const sendMessageSchema = z.object({
  content: z.string().min(1, "Message content is required"),
});
export type SendMessageBody = z.infer<typeof sendMessageSchema>;

export const confirmRuleSchema = z.object({
  name: z.string().min(1, "Rule name is required").optional(),
  description: z.string().optional(),
});
export type ConfirmRuleBody = z.infer<typeof confirmRuleSchema>;

export const createRuleSchema = z.object({
  name: z.string().min(1, "Rule name is required"),
  description: z.string().optional(),
  ruleType: ruleTypeSchema,
  condition: z.record(z.unknown()),
  action: z.record(z.unknown()).default({}),
  enabled: z.boolean().default(true),
  orgId: z.string().min(1, "orgId is required"),
});
export type CreateRuleBody = z.infer<typeof createRuleSchema>;

export const updateRuleSchema = z.object({
  name: z.string().min(1).optional(),
  description: z.string().optional(),
  condition: z.record(z.unknown()).optional(),
  action: z.record(z.unknown()).optional(),
  enabled: z.boolean().optional(),
});
export type UpdateRuleBody = z.infer<typeof updateRuleSchema>;

export const evaluateRequestSchema = z.object({
  orgId: z.string().min(1, "orgId is required"),
  ruleType: ruleTypeSchema,
  context: z.record(z.unknown()),
});
export type EvaluateRequestBody = z.infer<typeof evaluateRequestSchema>;

export const testRuleRequestSchema = z.object({
  context: z.record(z.unknown()),
});
export type TestRuleRequestBody = z.infer<typeof testRuleRequestSchema>;

export const jsonLogicSchema = z.record(z.unknown());
export type JsonLogic = z.infer<typeof jsonLogicSchema>;

export const previewRuleSchema = z.object({
  ruleType: ruleTypeSchema,
  condition: z.record(z.unknown()),
  action: z.record(z.unknown()).optional(),
});
export type PreviewRuleBody = z.infer<typeof previewRuleSchema>;

// Structured rule extraction schema (from GenAI principles)
export const extractedRuleConditionSchema = z.object({
  field: z.string(),
  operator: z.enum([">", "<", ">=", "<=", "==", "!=", "===", "!=="]),
  value: z.union([z.number(), z.string(), z.boolean()]),
});

export const extractedRuleSchema = z.object({
  ruleType: ruleTypeSchema,
  conditions: z.array(extractedRuleConditionSchema),
  primaryProvider: z.enum(["doordash", "uber"]).optional(),
  fallbackProvider: z.enum(["doordash", "uber"]).nullable().optional(),
  confidence: z.number().min(0).max(1).optional(),
  name: z.string().optional(),
  description: z.string().optional(),
});
export type ExtractedRuleStructured = z.infer<typeof extractedRuleSchema>;
