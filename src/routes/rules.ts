import { Router, Request, Response } from "express";
import { previewRuleSchema } from "../schema";
import {
  validateRule,
  explainRule,
  testRuleOnSampleData,
} from "../services/ruleEngine";

const router = Router();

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

export default router;
