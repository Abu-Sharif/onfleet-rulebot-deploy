/// <reference path="../types/json-logic-js.d.ts" />
import jsonLogic from "json-logic-js";
import type { RuleType } from "../schema/ruleDataElements";
import { getPathsForRuleType } from "../schema/ruleDataElements";

type JsonLogicNode = Record<string, unknown> | unknown[];

// Normalize array indices in var paths so that paths like
// "provider_quotes[0].fee" match schema entries like "provider_quotes[].fee".
function normalizeArrayIndices(path: string): string {
  // Replace [0], [1], [123], etc. with []
  return path.replace(/\[\d+\]/g, "[]");
}

function collectVarPaths(node: unknown, out: Set<string>): void {
  if (node === null || node === undefined) return;
  if (typeof node !== "object") return;
  const obj = node as Record<string, unknown>;
  if (Array.isArray(obj)) {
    for (const item of obj) collectVarPaths(item, out);
    return;
  }
  if (obj["var"] !== undefined) {
    const v = obj["var"];
    const path = Array.isArray(v) ? String(v[0]) : String(v);
    if (path) out.add(path);
    return;
  }
  for (const key of Object.keys(obj)) {
    collectVarPaths(obj[key], out);
  }
}

/** Returns the set of data paths (var) used in a JSONLogic condition. */
export function getUsedPaths(condition: Record<string, unknown>): string[] {
  const paths = new Set<string>();
  collectVarPaths(condition, paths);
  return Array.from(paths).sort();
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export function validateRule(
  condition: Record<string, unknown>,
  ruleType: RuleType
): ValidationResult {
  const allowedPaths = getPathsForRuleType(ruleType);
  const usedPaths = new Set<string>();
  collectVarPaths(condition, usedPaths);
  const errors: string[] = [];
  for (const rawPath of usedPaths) {
    // Check exact match first
    if (allowedPaths.has(rawPath)) {
      continue;
    }
    // Then check normalized form for array indices
    const normalized = normalizeArrayIndices(rawPath);
    if (!allowedPaths.has(normalized)) {
      errors.push(
        `Field "${rawPath}" is not available for rule type "${ruleType}"`
      );
    }
  }
  return {
    valid: errors.length === 0,
    errors,
  };
}

function explainNode(node: unknown): string {
  if (node === null || node === undefined) return "—";
  if (typeof node !== "object") return String(node);
  const obj = node as Record<string, unknown>;
  if (Array.isArray(obj)) {
    return "[" + obj.map((x) => explainNode(x)).join(", ") + "]";
  }
  const op = Object.keys(obj)[0];
  const val = obj[op];
  const args = Array.isArray(val) ? val : [val];
  switch (op) {
    case "var":
      return `\`${args[0]}\``;
    case ">":
      return `${explainNode(args[0])} > ${explainNode(args[1])}`;
    case ">=":
      return `${explainNode(args[0])} ≥ ${explainNode(args[1])}`;
    case "<":
      return `${explainNode(args[0])} < ${explainNode(args[1])}`;
    case "<=":
      return `${explainNode(args[0])} ≤ ${explainNode(args[1])}`;
    case "==":
      return `${explainNode(args[0])} equals ${explainNode(args[1])}`;
    case "===":
      return `${explainNode(args[0])} equals ${explainNode(args[1])}`;
    case "!=":
    case "!==":
      return `${explainNode(args[0])} not equals ${explainNode(args[1])}`;
    case "and":
      return args.map((a) => explainNode(a)).join(" and ");
    case "or":
      return "(" + args.map((a) => explainNode(a)).join(" or ") + ")";
    case "if": {
      const [cond, thenVal, elseVal] = args;
      const thenStr = explainNode(thenVal);
      const elseStr = elseVal !== undefined ? explainNode(elseVal) : "—";
      return `If ${explainNode(cond)} → ${thenStr}, otherwise → ${elseStr}`;
    }
    default:
      return `${op}(${args.map((a) => explainNode(a)).join(", ")})`;
  }
}

export function explainRule(condition: Record<string, unknown>): string {
  return explainNode(condition);
}

export interface SampleResult {
  contextSummary: string;
  context: Record<string, unknown>;
  result: unknown;
}

function buildSampleContexts(ruleType: RuleType): Record<string, unknown>[] {
  const base: Record<string, unknown>[] = [
    {
      order: {
        order_value: 20000,
        task_id: "sample-1",
        hub_id: "hub_1",
      },
      distance_km: 5.2,
    },
    {
      order: {
        order_value: 5000,
        task_id: "sample-2",
        hub_id: "hub_1",
      },
      distance_km: 2.1,
    },
    {
      order: {
        order_value: 15000,
        task_id: "sample-3",
        hub_id: "hub_1",
      },
      distance_km: 8,
    },
  ];
  if (ruleType === "quote_evaluation") {
    return base.map((ctx, i) => ({
      ...ctx,
      provider_quotes: [
        { provider: "doordash", fee: 1200 + i * 100, quote_id: `q-${i}-1` },
        { provider: "uber", fee: 1500 + i * 100, quote_id: `q-${i}-2` },
      ],
    }));
  }
  return base;
}

export function testRuleOnSampleData(
  condition: Record<string, unknown>,
  ruleType: RuleType
): SampleResult[] {
  const contexts = buildSampleContexts(ruleType);
  return contexts.map((context) => {
    const result = jsonLogic.apply(condition, context);
    const orderVal = (context.order as Record<string, unknown>)?.order_value;
    const summary =
      typeof orderVal === "number"
        ? `Order value $${(orderVal / 100).toFixed(2)}`
        : "Sample order";
    return {
      contextSummary: summary,
      context,
      result,
    };
  });
}

export function evaluateRule(
  condition: Record<string, unknown>,
  context: Record<string, unknown>
): unknown {
  return jsonLogic.apply(condition, context);
}
