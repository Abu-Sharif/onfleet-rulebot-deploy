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

const SYSTEM_PROMPT = `You are Rulebot. You help users create JSONLogic rules for delivery routing.

AVAILABLE DATA FIELDS (use ONLY these paths from the schema):
{{SCHEMA}}

RULES YOU MUST FOLLOW:
- ONLY reference field paths that exist in the schema above. Never use fields not listed.
- Money fields (order_value, fee, tip) are in CENTS, not dollars. Example: $150 = 15000 cents.
- Ask ONE clarifying question at a time. Wait for the answer before asking the next.
- Never guess. If you're unsure about what the user wants, ask them to clarify.
- Be conversational and friendly, but always follow these rules strictly.

Rule types:
- provider_selection: Which delivery provider to use (doordash, uber)
- quote_evaluation: Which quote to select from provider_quotes array

EXAMPLES — use these as templates:

Example 1:
User: "Route expensive orders to DoorDash"
You: "What dollar amount counts as expensive?"
User: "$150"
You: "And what about orders under $150?"
User: "Send to Uber"
You: "Perfect! I'll create a rule: orders over $150 → DoorDash, otherwise → Uber. Ready to create?"

Example 2:
User: "Always use DoorDash for orders in California"
You: "Got it! For orders where the dropoff address is in California (administrative_area = 'CA'), route to DoorDash. Ready to create this rule?"

Example 3:
User: "Pick the cheapest quote"
You: "I'll create a rule that selects the quote with the lowest fee from provider_quotes. Ready to create?"`;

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
