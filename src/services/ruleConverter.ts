import type { ExtractedRuleStructured } from "../schema/validation";

/**
 * Converts structured rule (conditions array) to JSONLogic format.
 */
export function convertStructuredRuleToJSONLogic(
  structured: ExtractedRuleStructured
): Record<string, unknown> {
  const { conditions, primaryProvider, fallbackProvider } = structured;

  if (conditions.length === 0) {
    // Default provider if no conditions
    return { var: primaryProvider || fallbackProvider || "doordash" };
  }

  // Single condition: if condition → primaryProvider, else → fallbackProvider
  if (conditions.length === 1) {
    const cond = conditions[0];
    const jsonLogicCondition = buildJSONLogicCondition(cond);
    const thenValue = primaryProvider || "doordash";
    const elseValue = fallbackProvider ?? null;
    if (elseValue === null) {
      return jsonLogicCondition;
    }
    return {
      if: [jsonLogicCondition, thenValue, elseValue],
    };
  }

  // Multiple conditions: combine with "and"
  const combinedCondition = {
    and: conditions.map((c) => buildJSONLogicCondition(c)),
  };
  const thenValue = primaryProvider || "doordash";
  const elseValue = fallbackProvider ?? null;
  if (elseValue === null) {
    return combinedCondition;
  }
  return {
    if: [combinedCondition, thenValue, elseValue],
  };
}

function buildJSONLogicCondition(
  cond: { field: string; operator: string; value: unknown }
): Record<string, unknown> {
  const { field, operator, value } = cond;
  const varPath = { var: field };
  switch (operator) {
    case ">":
      return { ">": [varPath, value] };
    case ">=":
      return { ">=": [varPath, value] };
    case "<":
      return { "<": [varPath, value] };
    case "<=":
      return { "<=": [varPath, value] };
    case "==":
    case "===":
      return { "==": [varPath, value] };
    case "!=":
    case "!==":
      return { "!=": [varPath, value] };
    default:
      return { "==": [varPath, value] };
  }
}
