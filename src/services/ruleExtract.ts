import OpenAI from "openai";
import { getSchemaForSystemPrompt } from "../schema";
import type { ChatMessage } from "./chat";

const apiKey = process.env.AIMLAPI ?? process.env.OPENAI_API_KEY;
const baseURL = process.env.OPENAI_BASE_URL;
const model = process.env.OPENAI_MODEL ?? "gpt-4o-mini";

const client = apiKey
  ? new OpenAI({ apiKey, baseURL: baseURL || undefined })
  : null;

const EXTRACT_PROMPT = `You extract delivery routing rules from conversations into a strict JSON format.

AVAILABLE DATA FIELDS (money is in CENTS; use these paths in JSONLogic):
{{SCHEMA}}

Given the conversation, output ONLY a single JSON object (no markdown, no code fence, no explanation) with exactly these keys:
- ruleType: "provider_selection" or "quote_evaluation"
- condition: a JSONLogic object (e.g. {"if": [{"\u003e": [{"var": "order.order_value"}, 15000]}, "doordash", "uber"]}). Use "var" for field paths. Money values in CENTS (e.g. $150 = 15000).
- action: object (e.g. {"provider": "doordash"})
- name: short human-readable rule name (string)
- description: optional one-line description (string)

If the conversation does not contain enough information to build a complete rule, return {"error": "describe what is missing"}.
Otherwise return only the JSON object.`;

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
  const userMessage = `Conversation:\n${conversationText}\n\nOutput the JSON object for the rule (or {"error": "..."} if not enough info):`;
  const completion = await client.chat.completions.create({
    model,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "user", content: userMessage },
    ],
    max_tokens: 1024,
    temperature: 0.2,
  });
  const content = completion.choices[0]?.message?.content;
  if (!content) {
    return { ok: false, error: "Empty response from API" };
  }
  const parsed = parseJsonFromResponse(content);
  if (!parsed) {
    return { ok: false, error: "Could not parse JSON from response" };
  }
  if (parsed.error && typeof parsed.error === "string") {
    return { ok: false, error: parsed.error };
  }
  const ruleType = parsed.ruleType as string | undefined;
  const condition = parsed.condition as Record<string, unknown> | undefined;
  const name = parsed.name as string | undefined;
  if (
    !ruleType ||
    !condition ||
    typeof name !== "string" ||
    !["provider_selection", "quote_evaluation"].includes(ruleType)
  ) {
    return {
      ok: false,
      error: "Response missing ruleType, condition, or name",
    };
  }
  const action =
    typeof parsed.action === "object" && parsed.action !== null
      ? (parsed.action as Record<string, unknown>)
      : {};
  return {
    ok: true,
    rule: {
      ruleType: ruleType as "provider_selection" | "quote_evaluation",
      condition,
      action,
      name,
      description:
        typeof parsed.description === "string" ? parsed.description : undefined,
    },
  };
}
