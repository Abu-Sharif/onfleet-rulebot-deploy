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

/** Normalize array indices: provider_quotes[0].fee → provider_quotes[].fee */
function normalizePath(path: string): string {
  return path.replace(/\[\d+\]/g, "[]");
}

export interface FormFieldConfig {
  path: string;
  label: string;
  inputType: "dollars" | "number" | "text" | "select" | "checkbox";
  defaultValue: string | number | boolean;
  options?: { value: string; label: string }[];
  hint?: string;
}

/** Build form field configs for user-friendly test inputs. */
export function getFormFieldsForPaths(
  usedPaths: string[],
  ruleType: RuleType
): FormFieldConfig[] {
  const elements = loadRuleDataElements();
  const pathToProp = new Map<string, DataElementProperty>();
  for (const el of elements) {
    if (!el.availableIn.includes(ruleType)) continue;
    if (el.properties) {
      for (const p of el.properties) {
        pathToProp.set(p.path, p);
        pathToProp.set(normalizePath(p.path), p);
      }
    }
  }

  const fields: FormFieldConfig[] = [];
  const seen = new Set<string>();

  for (const rawPath of usedPaths) {
    if (seen.has(rawPath)) continue;
    seen.add(rawPath);

    const normPath = normalizePath(rawPath);
    const prop = pathToProp.get(normPath) ?? pathToProp.get(rawPath);
    const label = pathToLabel(rawPath, prop?.description);
    const { inputType, defaultValue, options } = inferInputConfig(rawPath, prop);

    fields.push({
      path: rawPath,
      label,
      inputType,
      defaultValue,
      options: options?.map((v) => ({ value: v, label: v })),
      hint: prop?.note,
    });
  }

  return fields.sort((a, b) => a.path.localeCompare(b.path));
}

function pathToLabel(path: string, desc?: string): string {
  const idxMatch = path.match(/\[(\d+)\]/);
  const idx = idxMatch ? idxMatch[1] : null;
  const match = path.match(/\.([^.\[\]]+)(?:\[\])?$/);
  const lastPart = match ? match[1] : path;
  if (desc && desc.length < 50 && !idx) return desc;
  const friendly: Record<string, string> = {
    order_value: "Order value ($)",
    fee: "Fee ($)",
    tip: "Tip ($)",
    distance_km: "Distance (km)",
    administrative_area: "State",
    locality: "City",
    postal_code: "ZIP / Postal code",
    address_line1: "Street address",
    country_code: "Country code",
    provider: "Provider",
    task_id: "Task ID",
    hub_id: "Hub ID",
    proof_of_delivery: "Whether proof of delivery is required",
    age_verification: "Whether age verification is required",
    signature: "Whether a signature is required",
  };
  const base = friendly[lastPart] ?? lastPart.replace(/_/g, " ");
  return idx ? `Quote ${Number(idx) + 1} ${base}` : base;
}

function inferInputConfig(
  path: string,
  prop?: DataElementProperty
): {
  inputType: FormFieldConfig["inputType"];
  defaultValue: string | number | boolean;
  options?: string[];
} {
  const isDollars =
    path.includes("order_value") ||
    path.includes(".fee") ||
    path.includes(".tip");
  if (isDollars)
    return { inputType: "dollars", defaultValue: 200 };

  if (path.includes("administrative_area"))
    return {
      inputType: "select",
      defaultValue: "CA",
      options: prop?.commonValues ?? ["CA", "NY", "TX", "FL", "IL", "PA", "OH", "GA", "NC", "MI"],
    };

  if (path.includes(".provider"))
    return {
      inputType: "select",
      defaultValue: "doordash",
      options: prop?.allowedValues ?? ["doordash", "uber"],
    };

  if (path === "distance_km")
    return { inputType: "number", defaultValue: 5.2 };

  if (prop?.type === "boolean")
    return { inputType: "checkbox", defaultValue: false };

  if (prop?.type === "number")
    return { inputType: "number", defaultValue: 0 };

  return { inputType: "text", defaultValue: "" };
}
