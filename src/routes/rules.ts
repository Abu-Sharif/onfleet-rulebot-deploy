import { Router, Request, Response } from "express";
import mongoose from "mongoose";
import { Rule } from "../models";
import {
  previewRuleSchema,
  createRuleSchema,
  updateRuleSchema,
  evaluateRequestSchema,
  testRuleRequestSchema,
  getFormFieldsForPaths,
} from "../schema";
import {
  validateRule,
  explainRule,
  evaluateRule,
  getUsedPaths,
} from "../services/ruleEngine";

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
      usedPaths: null,
      condition,
    });
  }
  const explanation = explainRule(condition);
  const usedPaths = getUsedPaths(condition);
  return res.json({
    valid: true,
    errors: [],
    explanation,
    usedPaths,
    condition,
  });
});

router.post("/evaluate", async (req: Request, res: Response) => {
  const parsed = evaluateRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({
      error: "Validation failed",
      details: parsed.error.flatten().fieldErrors,
    });
  }
  const { orgId, ruleType, context } = parsed.data;
  if (!mongoose.Types.ObjectId.isValid(orgId)) {
    return res.status(400).json({ error: "Invalid orgId" });
  }
  const rules = await Rule.find({
    orgId: new mongoose.Types.ObjectId(orgId),
    enabled: true,
    ruleType,
  }).sort({ createdAt: 1 });
  for (const rule of rules) {
    const result = evaluateRule(rule.condition, context);
    const truthy =
      result !== null &&
      result !== undefined &&
      result !== false &&
      result !== "" &&
      (typeof result !== "object" || (Array.isArray(result) ? result.length > 0 : Object.keys(result as object).length > 0));
    if (truthy) {
      const response: Record<string, unknown> = {
        result,
        matchedRule: {
          id: rule._id.toString(),
          name: rule.name,
        },
        reason: explainRule(rule.condition),
      };
      if (ruleType === "provider_selection" && typeof result === "string") {
        response.selectedProvider = result;
      }
      if (ruleType === "quote_evaluation") {
        response.selectedQuote = result;
      }
      return res.json(response);
    }
  }
  return res.json({
    result: null,
    selectedProvider: null,
    selectedQuote: null,
    matchedRule: null,
    reason: "No rule matched",
  });
});

function buildDefaultTestContext(ruleType: string): Record<string, unknown> {
  const base: Record<string, unknown> = {
    order: {
      order_value: 20000,
      task_id: "test-order-1",
      hub_id: "hub_1",
      dropoff_requirements: {
        proof_of_delivery: false,
        age_verification: false,
        signature: false,
      },
    },
    distance_km: 5.2,
  };
  if (ruleType === "quote_evaluation") {
    return {
      ...base,
      provider_quotes: [
        { provider: "doordash", fee: 1200, quote_id: "q-1" },
        { provider: "uber", fee: 1500, quote_id: "q-2" },
      ],
    };
  }
  return base;
}

router.get("/:id/test-template", async (req: Request, res: Response) => {
  const { id } = req.params;
  if (!mongoose.Types.ObjectId.isValid(id)) {
    return res.status(400).json({ error: "Invalid rule id" });
  }
  const rule = await Rule.findById(id);
  if (!rule) {
    return res.status(404).json({ error: "Rule not found" });
  }
  const usedPaths = getUsedPaths(rule.condition);
  const defaultContext = buildDefaultTestContext(rule.ruleType);
  const fields = getFormFieldsForPaths(usedPaths, rule.ruleType);
  return res.json({
    usedPaths,
    defaultContext,
    ruleType: rule.ruleType,
    fields,
  });
});

router.post("/:id/test", async (req: Request, res: Response) => {
  const parsed = testRuleRequestSchema.safeParse(req.body);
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
  const { context } = parsed.data;
  const result = evaluateRule(rule.condition, context);
  const truthy =
    result !== null &&
    result !== undefined &&
    result !== false &&
    result !== "" &&
    (typeof result !== "object" ||
      (Array.isArray(result)
        ? result.length > 0
        : Object.keys(result as object).length > 0));
  const response: Record<string, unknown> = {
    result: truthy ? result : null,
    matched: truthy,
    reason: explainRule(rule.condition),
  };
  if (rule.ruleType === "provider_selection" && typeof result === "string") {
    response.selectedProvider = truthy ? result : null;
  }
  if (rule.ruleType === "quote_evaluation") {
    response.selectedQuote = truthy ? result : null;
  }
  return res.json(response);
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
