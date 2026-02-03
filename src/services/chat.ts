import OpenAI from "openai";
import { getSchemaForSystemPrompt } from "../schema";

const apiKey = process.env.AIMLAPI ?? process.env.OPENAI_API_KEY;
const baseURL = process.env.OPENAI_BASE_URL; // e.g. https://api.aimlapi.com/v1
const model = process.env.OPENAI_MODEL ?? "gpt-4o-mini";
const temperature = process.env.OPENAI_TEMPERATURE
  ? parseFloat(process.env.OPENAI_TEMPERATURE)
  : 0.7;

const client = apiKey
  ? new OpenAI({ apiKey, baseURL: baseURL || undefined })
  : null;

const SYSTEM_PROMPT = `You are Rulebot, helping users create delivery routing rules.

AVAILABLE DATA FIELDS (use these paths in rules; money is in CENTS):
{{SCHEMA}}

YOUR JOB:
1. Understand what rule the user wants.
2. Ask clarifying questions if needed (one at a time).
3. Once you have enough info, summarize the rule and say you're ready to create it.

RULES:
- Be conversational and friendly.
- Ask ONE question at a time.
- Money fields use CENTS (e.g. $150 = 15000).
- Only reference field paths that exist in the schema above.
- Rule types: provider_selection (which provider to use) or quote_evaluation (which quote to pick).`;

function buildSystemPrompt(): string {
  const schemaJson = getSchemaForSystemPrompt();
  return SYSTEM_PROMPT.replace("{{SCHEMA}}", schemaJson);
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export async function getChatResponse(messages: ChatMessage[]): Promise<string> {
  if (!client) {
    throw new Error("AIMLAPI or OPENAI_API_KEY is not set");
  }
  const systemPrompt = buildSystemPrompt();
  const apiMessages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: "system", content: systemPrompt },
    ...messages.map((m) => ({
      role: m.role as "user" | "assistant",
      content: m.content,
    })),
  ];
  const completion = await client.chat.completions.create({
    model,
    messages: apiMessages,
    max_tokens: 1024,
    temperature,
  });
  const choice = completion.choices[0];
  if (!choice?.message?.content) {
    throw new Error("Empty response from chat API");
  }
  return choice.message.content;
}
