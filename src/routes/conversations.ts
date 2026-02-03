import { Router, Request, Response } from "express";
import mongoose from "mongoose";
import { Conversation } from "../models";
import {
  createConversationSchema,
  sendMessageSchema,
} from "../schema";
import { getChatResponse } from "../services/chat";
import { extractRuleFromMessages } from "../services/ruleExtract";
import {
  validateRule,
  explainRule,
  testRuleOnSampleData,
} from "../services/ruleEngine";

const router = Router();

router.post("/", async (req: Request, res: Response) => {
  const parsed = createConversationSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: "Validation failed",
      details: parsed.error.flatten().fieldErrors,
    });
  }
  const { orgId } = parsed.data;
  if (!mongoose.Types.ObjectId.isValid(orgId)) {
    return res.status(400).json({ error: "Invalid orgId" });
  }
  const conversation = await Conversation.create({
    orgId: new mongoose.Types.ObjectId(orgId),
    messages: [],
    status: "drafting",
  });
  return res.status(201).json({
    id: conversation._id.toString(),
    orgId: conversation.orgId.toString(),
    messages: conversation.messages,
    status: conversation.status,
    createdAt: conversation.createdAt,
  });
});

router.post("/:id/messages", async (req: Request, res: Response) => {
  const parsed = sendMessageSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: "Validation failed",
      details: parsed.error.flatten().fieldErrors,
    });
  }
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ error: "Invalid conversation id" });
  }
  const conversation = await Conversation.findById(id);
  if (!conversation) {
    return res.status(404).json({ error: "Conversation not found" });
  }
  const userContent = parsed.data.content;
  conversation.messages.push({ role: "user", content: userContent });
  try {
    const assistantContent = await getChatResponse(conversation.messages);
    conversation.messages.push({ role: "assistant", content: assistantContent });
    await conversation.save();
    return res.json({
      message: { role: "assistant" as const, content: assistantContent },
      conversation: {
        id: conversation._id.toString(),
        orgId: conversation.orgId.toString(),
        messages: conversation.messages,
        status: conversation.status,
      },
    });
  } catch (err) {
    conversation.messages.pop();
    await conversation.save();
    const message = err instanceof Error ? err.message : "Chat request failed";
    return res.status(502).json({ error: message });
  }
});

router.get("/:id", async (req: Request, res: Response) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ error: "Invalid conversation id" });
  }
  const conversation = await Conversation.findById(id);
  if (!conversation) {
    return res.status(404).json({ error: "Conversation not found" });
  }
  return res.json({
    id: conversation._id.toString(),
    orgId: conversation.orgId.toString(),
    messages: conversation.messages,
    status: conversation.status,
    currentRuleDraft: conversation.currentRuleDraft,
    createdAt: conversation.createdAt,
    updatedAt: conversation.updatedAt,
  });
});

router.post("/:id/generate-rule", async (req: Request, res: Response) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ error: "Invalid conversation id" });
  }
  const conversation = await Conversation.findById(id);
  if (!conversation) {
    return res.status(404).json({ error: "Conversation not found" });
  }
  if (!conversation.messages.length) {
    return res.status(400).json({ error: "No messages in conversation" });
  }
  const extracted = await extractRuleFromMessages(conversation.messages);
  if (!extracted.ok) {
    return res.json({
      valid: false,
      errors: [extracted.error],
      explanation: null,
      sampleResults: null,
      ruleType: null,
      condition: null,
      action: null,
      name: null,
      description: null,
    });
  }
  const { rule } = extracted;
  const validation = validateRule(rule.condition, rule.ruleType);
  if (!validation.valid) {
    return res.json({
      valid: false,
      errors: validation.errors,
      explanation: null,
      sampleResults: null,
      ruleType: rule.ruleType,
      condition: rule.condition,
      action: rule.action,
      name: rule.name,
      description: rule.description,
    });
  }
  const explanation = explainRule(rule.condition);
  const sampleResults = testRuleOnSampleData(rule.condition, rule.ruleType);
  return res.json({
    valid: true,
    errors: [],
    explanation,
    sampleResults,
    ruleType: rule.ruleType,
    condition: rule.condition,
    action: rule.action,
    name: rule.name,
    description: rule.description,
  });
});

export default router;
