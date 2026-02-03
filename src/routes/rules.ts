import { Router, Request, Response } from "express";
import mongoose from "mongoose";
import { Rule } from "../models";
import {
  previewRuleSchema,
  createRuleSchema,
  updateRuleSchema,
} from "../schema";
import { validateRule, explainRule, testRuleOnSampleData } from "../services/ruleEngine";

const router = Router();

function toRuleResponse(rule: { _id: mongoose.Types.ObjectId; name: string; description?: string; ruleType: string; condition: Record<string, unknown>; action: Record<string, unknown>; enabled: boolean; orgId: mongoose.Types.ObjectId; createdAt: Date; updatedAt: Date }) {
  return {
    id: rule._id.toString(),
    name: rule.name,
    description: rule.description,
    ruleType: rule.ruleType,
    condition: rule.condition,
    action: rule.action,
    enabled: rule.enabled,
    orgId: rule.orgId.toString(),
    createdAt: rule.createdAt,
    updatedAt: rule.updatedAt,
  };
}

router.post("/preview", async (req: Request, res: Response) => {
  const parsed = previewRuleSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: "Validation failed",
      details: parsed.error.flatten().fieldErrors,
    });
  }
  const { ruleType, condition } = parsed.data;
  const validation = validateRule(condition, ruleType);
  if (!validation.valid) {
    return res.json({
      valid: false,
      errors: validation.errors,
      explanation: null,
      sampleResults: null,
      condition,
    });
  }
  const explanation = explainRule(condition);
  const sampleResults = testRuleOnSampleData(condition, ruleType);
  return res.json({
    valid: true,
    errors: [],
    explanation,
    sampleResults,
    condition,
  });
});

router.post("/", async (req: Request, res: Response) => {
  const parsed = createRuleSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: "Validation failed",
      details: parsed.error.flatten().fieldErrors,
    });
  }
  const { name, description, ruleType, condition, action, enabled, orgId } =
    parsed.data;
  const validation = validateRule(condition, ruleType);
  if (!validation.valid) {
    return res.status(400).json({
      error: "Invalid rule",
      details: validation.errors,
    });
  }
  if (!mongoose.Types.ObjectId.isValid(orgId)) {
    return res.status(400).json({ error: "Invalid orgId" });
  }
  const rule = await Rule.create({
    name,
    description,
    ruleType,
    condition,
    action: action ?? {},
    enabled: enabled ?? true,
    orgId: new mongoose.Types.ObjectId(orgId),
  });
  return res.status(201).json(toRuleResponse(rule));
});

router.get("/", async (req: Request, res: Response) => {
  const orgId = req.query.orgId as string | undefined;
  if (!orgId) {
    return res.status(400).json({ error: "orgId query parameter is required" });
  }
  if (!mongoose.Types.ObjectId.isValid(orgId)) {
    return res.status(400).json({ error: "Invalid orgId" });
  }
  const enabled = req.query.enabled;
  const filter: { orgId: mongoose.Types.ObjectId; enabled?: boolean } = {
    orgId: new mongoose.Types.ObjectId(orgId),
  };
  if (enabled === "true") filter.enabled = true;
  if (enabled === "false") filter.enabled = false;
  const rules = await Rule.find(filter).sort({ createdAt: -1 });
  return res.json(rules.map(toRuleResponse));
});

router.get("/:id", async (req: Request, res: Response) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ error: "Invalid rule id" });
  }
  const rule = await Rule.findById(id);
  if (!rule) {
    return res.status(404).json({ error: "Rule not found" });
  }
  return res.json(toRuleResponse(rule));
});

router.patch("/:id", async (req: Request, res: Response) => {
  const parsed = updateRuleSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: "Validation failed",
      details: parsed.error.flatten().fieldErrors,
    });
  }
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ error: "Invalid rule id" });
  }
  const rule = await Rule.findById(id);
  if (!rule) {
    return res.status(404).json({ error: "Rule not found" });
  }
  const updates = parsed.data;
  if (updates.condition !== undefined) {
    const validation = validateRule(updates.condition, rule.ruleType);
    if (!validation.valid) {
      return res.status(400).json({
        error: "Invalid rule condition",
        details: validation.errors,
      });
    }
  }
  Object.assign(rule, updates);
  await rule.save();
  return res.json(toRuleResponse(rule));
});

router.delete("/:id", async (req: Request, res: Response) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ error: "Invalid rule id" });
  }
  const rule = await Rule.findByIdAndDelete(id);
  if (!rule) {
    return res.status(404).json({ error: "Rule not found" });
  }
  return res.status(204).send();
});

export default router;
