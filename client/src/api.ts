const API_BASE = "/api";

export interface Message {
  role: "user" | "assistant";
  content: string;
}

export interface Conversation {
  id: string;
  orgId: string;
  messages: Message[];
  status: string;
  createdAt?: string;
  updatedAt?: string;
}

export async function createConversation(orgId: string): Promise<Conversation> {
  const res = await fetch(`${API_BASE}/conversations`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orgId }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || err.details?.orgId?.[0] || "Failed to create conversation");
  }
  return res.json();
}

export async function sendMessage(
  conversationId: string,
  content: string
): Promise<{ message: Message; conversation: Conversation }> {
  const res = await fetch(`${API_BASE}/conversations/${conversationId}/messages`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ content }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || "Failed to send message");
  }
  return res.json();
}

export async function getConversation(conversationId: string): Promise<Conversation> {
  const res = await fetch(`${API_BASE}/conversations/${conversationId}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || "Failed to load conversation");
  }
  return res.json();
}

export interface RulePreview {
  valid: boolean;
  errors: string[];
  explanation: string | null;
  usedPaths: string[] | null;
  ruleType: string | null;
  condition: Record<string, unknown> | null;
  action: Record<string, unknown> | null;
  name: string | null;
  description: string | null;
}

export interface FormFieldConfig {
  path: string;
  label: string;
  inputType: "dollars" | "number" | "text" | "select" | "checkbox";
  defaultValue: string | number | boolean;
  options?: { value: string; label: string }[];
  hint?: string;
}

export interface TestTemplate {
  usedPaths: string[];
  defaultContext: Record<string, unknown>;
  ruleType: string;
  fields: FormFieldConfig[];
}

export interface TestResult {
  result: unknown;
  matched: boolean;
  reason: string;
  selectedProvider?: string | null;
  selectedQuote?: unknown;
}

export async function generateRuleFromConversation(
  conversationId: string
): Promise<RulePreview> {
  const res = await fetch(
    `${API_BASE}/conversations/${conversationId}/generate-rule`,
    { method: "POST" }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || "Failed to generate rule");
  }
  return res.json();
}

export interface Rule {
  id: string;
  name: string;
  description?: string;
  ruleType: string;
  condition: Record<string, unknown>;
  action: Record<string, unknown>;
  enabled: boolean;
  orgId: string;
  createdAt: string;
  updatedAt: string;
}

export async function createRule(body: {
  name: string;
  description?: string;
  ruleType: string;
  condition: Record<string, unknown>;
  action?: Record<string, unknown>;
  enabled?: boolean;
  orgId: string;
}): Promise<Rule> {
  const res = await fetch(`${API_BASE}/rules`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    // Format validation errors
    let errorMsg = err.error || "Failed to save rule";
    if (err.details && typeof err.details === "object") {
      const detailsStr = Object.entries(err.details)
        .map(([field, errors]) => {
          const errorList = Array.isArray(errors) ? errors.join(", ") : String(errors);
          return `${field}: ${errorList}`;
        })
        .join("; ");
      errorMsg = `${errorMsg} (${detailsStr})`;
    }
    throw new Error(errorMsg);
  }
  return res.json();
}

export async function getRules(orgId: string): Promise<Rule[]> {
  const res = await fetch(`${API_BASE}/rules?orgId=${encodeURIComponent(orgId)}`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || "Failed to load rules");
  }
  return res.json();
}

export async function deleteRule(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/rules/${id}`, { method: "DELETE" });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || "Failed to delete rule");
  }
}

export async function getTestTemplate(ruleId: string): Promise<TestTemplate> {
  const res = await fetch(`${API_BASE}/rules/${ruleId}/test-template`);
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || "Failed to load test template");
  }
  return res.json();
}

export async function testRule(
  ruleId: string,
  context: Record<string, unknown>
): Promise<TestResult> {
  const res = await fetch(`${API_BASE}/rules/${ruleId}/test`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ context }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new Error(err.error || "Failed to test rule");
  }
  return res.json();
}
