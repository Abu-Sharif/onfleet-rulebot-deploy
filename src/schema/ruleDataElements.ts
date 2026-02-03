import * as fs from "fs";
import * as path from "path";

export type RuleType = "provider_selection" | "quote_evaluation";

export interface DataElementProperty {
  path: string;
  type: string;
  description: string;
  commonValues?: string[];
  allowedValues?: string[];
  note?: string;
}

export interface DataElement {
  name: string;
  type: string;
  description: string;
  availableIn: RuleType[];
  properties?: DataElementProperty[];
  nullable?: boolean;
  note?: string;
}

let cached: DataElement[] | null = null;

const SCHEMA_PATH = path.join(process.cwd(), "rules_data_elements.json");

export function loadRuleDataElements(): DataElement[] {
  if (cached) return cached;
  const raw = fs.readFileSync(SCHEMA_PATH, "utf-8");
  cached = JSON.parse(raw) as DataElement[];
  return cached;
}

export function getRuleDataElements(): DataElement[] {
  return loadRuleDataElements();
}

/**
 * Returns all allowed variable paths for a rule type (for JSONLogic "var" validation).
 */
export function getPathsForRuleType(ruleType: RuleType): Set<string> {
  const elements = loadRuleDataElements();
  const paths = new Set<string>();
  for (const el of elements) {
    if (!el.availableIn.includes(ruleType)) continue;
    if (el.properties) {
      for (const p of el.properties) {
        paths.add(p.path);
      }
    } else {
      paths.add(el.name);
    }
  }
  return paths;
}

/**
 * Returns the full schema as JSON string for use in AI system prompt.
 */
export function getSchemaForSystemPrompt(): string {
  return JSON.stringify(loadRuleDataElements(), null, 2);
}
