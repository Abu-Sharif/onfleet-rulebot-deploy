import OpenAI from "openai";
import { getSchemaForSystemPrompt } from "../schema";
import { extractedRuleSchema } from "../schema/validation";
import type { ChatMessage } from "./chat";
import { convertStructuredRuleToJSONLogic } from "./ruleConverter";

const apiKey = process.env.AIMLAPI ?? process.env.OPENAI_API_KEY;
const baseURL = process.env.OPENAI_BASE_URL;
const model = process.env.OPENAI_MODEL ?? "gpt-4o-mini";

const client = apiKey
  ? new OpenAI({ apiKey, baseURL: baseURL || undefined })
  : null;

const EXTRACT_PROMPT = `Extract the rule from this conversation.

AVAILABLE DATA FIELDS (money is in CENTS; use ONLY these paths):
{{SCHEMA}}

Return ONLY valid JSON — no extra text, no markdown, no code fence, no explanation.

Required JSON shape:
{
  "ruleType": "provider_selection" | "quote_evaluation",
  "conditions": [
    { "field": "<path>", "operator": ">"|"<"|">="|"<="|"=="|"!=", "value": <number|string|boolean> }
  ],
  "primaryProvider": "doordash" | "uber",
  "fallbackProvider": "doordash" | "uber" | null,
  "confidence": <0.0 to 1.0>,
  "name": "<short rule name>",
  "description": "<optional description>"
}

Rules:
- field: Must be a path from the schema above (e.g. "order.order_value", "order.dropoff_address.administrative_area")
- operator: Comparison operator
- value: For money fields (order_value, fee, tip), use CENTS (e.g. $150 = 15000)
- primaryProvider: The provider to use when conditions are true
- fallbackProvider: The provider to use when conditions are false (null if not specified)
- confidence: How confident you are (0.0 to 1.0)

If the conversation does not contain enough information, return:
{"error": "describe what is missing"}

Otherwise return ONLY the JSON object.`;

function buildExtractPrompt(): string {
  const schemaJson = getSchemaForSystemPrompt();
  return EXTRACT_PROMPT.replace("{{SCHEMA}}", schemaJson);
}

export interface ExtractedRule {
  ruleType: "provider_selection" | "quote_evaluation";
  condition: Record<string, unknown>;
  action: Record<string, unknown>;
  name: string;
  description?: string;
}

function parseJsonFromResponse(content: string): Record<string, unknown> | null {
  const trimmed = content.trim();
  // Remove markdown code fences if present
  const codeBlock = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const raw = codeBlock ? codeBlock[1].trim() : trimmed;
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export async function extractRuleFromMessages(
  messages: ChatMessage[]
): Promise<{ ok: true; rule: ExtractedRule } | { ok: false; error: string }> {
  if (!client) {
    return { ok: false, error: "AIMLAPI or OPENAI_API_KEY is not set" };
  }
  const systemPrompt = buildExtractPrompt();
  const conversationText = messages
    .map((m) => `${m.role}: ${m.content}`)
    .join("\n");
  const userMessage = `Conversation:\n${conversationText}\n\nExtract the rule and return ONLY the JSON object (or {"error": "..."} if not enough info):`;

  // Try to use JSON mode if supported (OpenAI API), fallback to regular mode
  const useJsonMode = !baseURL || baseURL.includes("openai.com");
  const completionParams: Parameters<typeof client.chat.completions.create>[0] = {
    model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userMessage },
    ],
    max_tokens: 1024,
    temperature: 0.2,
  };

  // Add JSON mode if using OpenAI (not all providers support this)
  if (useJsonMode) {
    (completionParams as { response_format?: { type: string } }).response_format = {
      type: "json_object",
    };
  }

  const completion = await client.chat.completions.create(completionParams);
  // Handle both regular and stream responses (we're not streaming, but type safety)
  if ("choices" in completion) {
    const content = completion.choices[0]?.message?.content;
    if (!content) {
      return { ok: false, error: "Empty response from OpenAI API" };
    }
    return processExtractedContent(content);
  } else {
    return { ok: false, error: "Unexpected stream response" };
  }
}

function processExtractedContent(content: string): { ok: true; rule: ExtractedRule } | { ok: false; error: string } {
  // Parse JSON
  const parsed = parseJsonFromResponse(content);
  if (!parsed) {
    return { ok: false, error: "Could not parse JSON from response" };
  }

  // Check for error
  if (parsed.error && typeof parsed.error === "string") {
    return { ok: false, error: parsed.error };
  }

  // Validate with Zod
  const validationResult = extractedRuleSchema.safeParse(parsed);
  if (!validationResult.success) {
    return {
      ok: false,
      error: `Invalid rule structure: ${validationResult.error.message}`,
    };
  }

  const structured = validationResult.data;

  // Convert structured rule to JSONLogic
  const condition = convertStructuredRuleToJSONLogic(structured);

  // Build action from providers
  const action: Record<string, unknown> = {};
  if (structured.primaryProvider) {
    action.provider = structured.primaryProvider;
  }

  // Generate name if not provided
  const name =
    structured.name ||
    `Rule: ${structured.conditions.map((c) => `${c.field} ${c.operator} ${c.value}`).join(" AND ")}`;

  return {
    ok: true,
    rule: {
      ruleType: structured.ruleType,
      condition,
      action,
      name,
      description: structured.description,
    },
  };
}
