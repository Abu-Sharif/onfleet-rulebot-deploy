import { useState, useEffect, useCallback } from "react";
import {
  createConversation,
  sendMessage,
  generateRuleFromConversation,
  createRule,
  getRules,
  deleteRule,
  getTestTemplate,
  testRule,
  type Message,
  type Conversation,
  type RulePreview,
  type Rule,
  type TestResult,
  type TestTemplate,
  type FormFieldConfig,
} from "./api";

const DEFAULT_ORG_ID = "000000000000000000000001";

function App() {
  const [orgId, setOrgId] = useState(DEFAULT_ORG_ID);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [rulePreview, setRulePreview] = useState<RulePreview | null>(null);
  const [generatingRule, setGeneratingRule] = useState(false);
  const [savingRule, setSavingRule] = useState(false);
  const [rules, setRules] = useState<Rule[]>([]);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const [testingRule, setTestingRule] = useState<Rule | null>(null);
  const [testTemplate, setTestTemplate] = useState<TestTemplate | null>(null);
  const [testFormValues, setTestFormValues] = useState<Record<string, string | number | boolean>>({});
  const [testResult, setTestResult] = useState<TestResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);
  const [testingLoading, setTestingLoading] = useState(false);

  const fetchRules = useCallback(async () => {
    if (!orgId) return;
    try {
      const list = await getRules(orgId);
      setRules(list);
    } catch {
      setRules([]);
    }
  }, [orgId]);

  useEffect(() => {
    if (conversation) fetchRules();
  }, [conversation, fetchRules]);

  const startConversation = async () => {
    setError(null);
    setRulePreview(null);
    setLoading(true);
    try {
      const conv = await createConversation(orgId);
      setConversation(conv);
      setMessages(conv.messages || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to start");
    } finally {
      setLoading(false);
    }
  };

  const handleSend = async () => {
    const text = input.trim();
    if (!text || !conversation) return;
    setError(null);
    setRulePreview(null);
    setSuccessMessage(null);
    setInput("");
    setMessages((prev) => [...prev, { role: "user", content: text }]);
    setLoading(true);
    try {
      const { conversation: updated } = await sendMessage(conversation.id, text);
      setMessages(updated.messages);
      setConversation(updated);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to send");
      setMessages((prev) => prev.slice(0, -1));
    } finally {
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handlePreviewRule = async () => {
    if (!conversation) return;
    setError(null);
    setGeneratingRule(true);
    try {
      const preview = await generateRuleFromConversation(conversation.id);
      setRulePreview(preview);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to generate rule");
    } finally {
      setGeneratingRule(false);
    }
  };

  const handleCancelPreview = () => {
    setRulePreview(null);
  };

  const handleConfirmRule = async () => {
    if (!rulePreview?.valid || !conversation) return;
    const { name, ruleType, condition, action, description } = rulePreview;
    if (!name || !ruleType || !condition) return;
    setSavingRule(true);
    setError(null);
    try {
      const ruleData = {
        name,
        description: description ?? undefined,
        ruleType,
        condition,
        action: (action && typeof action === "object" && !Array.isArray(action)) ? action : {},
        enabled: true,
        orgId: conversation.orgId,
      };
      console.log("Saving rule:", ruleData);
      await createRule(ruleData);
      setSuccessMessage(`Rule "${name}" saved.`);
      setRulePreview(null);
      await fetchRules();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to save rule");
    } finally {
      setSavingRule(false);
    }
  };

  const handleDeleteRule = async (id: string) => {
    try {
      await deleteRule(id);
      await fetchRules();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to delete");
    }
  };

  const getByPath = (obj: Record<string, unknown>, path: string): unknown => {
    const parts = path.split(/\.|\[|\]/).filter(Boolean);
    return parts.reduce((cur: unknown, k) => {
      if (cur == null || typeof cur !== "object") return undefined;
      return (cur as Record<string, unknown>)[k];
    }, obj);
  };

  const setByPath = (obj: Record<string, unknown>, path: string, value: unknown): void => {
    const parts = path.split(/\.|\[|\]/).filter(Boolean);
    let cur: Record<string, unknown> = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      const key = parts[i];
      const nextKey = parts[i + 1];
      const isArrayIndex = /^\d+$/.test(nextKey);
      if (!(key in cur)) {
        (cur as Record<string, unknown>)[key] = isArrayIndex ? [] : {};
      }
      cur = (cur as Record<string, unknown>)[key] as Record<string, unknown>;
    }
    (cur as Record<string, unknown>)[parts[parts.length - 1]] = value;
  };

  const getInitialFormValue = (field: FormFieldConfig, ctx: Record<string, unknown>): string | number | boolean => {
    const raw = getByPath(ctx, field.path);
    if (field.inputType === "dollars") {
      const n = Number(raw);
      return isNaN(n) ? (field.defaultValue as number) : Math.round(n / 100);
    }
    if (raw !== undefined && raw !== null) return raw as string | number | boolean;
    return field.defaultValue as string | number | boolean;
  };

  const buildContextFromForm = (
    template: TestTemplate,
    formValues: Record<string, string | number | boolean>
  ): Record<string, unknown> => {
    const ctx = JSON.parse(JSON.stringify(template.defaultContext));
    for (const field of template.fields) {
      const v = formValues[field.path];
      if (v === undefined) continue;
      let storageValue: unknown = v;
      if (field.inputType === "dollars") {
        storageValue = Math.round(Number(v) * 100);
      } else if (field.inputType === "number") {
        storageValue = Number(v);
      } else if (field.inputType === "checkbox") {
        storageValue = Boolean(v);
      }
      setByPath(ctx, field.path, storageValue);
    }
    return ctx;
  };

  const handleOpenTest = async (rule: Rule) => {
    setTestError(null);
    setTestResult(null);
    setTestingRule(rule);
    setTestTemplate(null);
    setTestFormValues({});
    setTestingLoading(true);
    try {
      const template = await getTestTemplate(rule.id);
      setTestTemplate(template);
      const initial: Record<string, string | number | boolean> = {};
      for (const f of template.fields) {
        initial[f.path] = getInitialFormValue(f, template.defaultContext);
      }
      setTestFormValues(initial);
    } catch (e) {
      setTestError(e instanceof Error ? e.message : "Failed to load template");
    } finally {
      setTestingLoading(false);
    }
  };

  const handleCloseTest = () => {
    setTestingRule(null);
    setTestTemplate(null);
    setTestFormValues({});
    setTestResult(null);
    setTestError(null);
  };

  const handleRunTest = async () => {
    if (!testingRule || !testTemplate) return;
    const context = buildContextFromForm(testTemplate, testFormValues);
    setTestError(null);
    setTestResult(null);
    setTestingLoading(true);
    try {
      const result = await testRule(testingRule.id, context);
      setTestResult(result);
    } catch (e) {
      setTestError(e instanceof Error ? e.message : "Test failed");
    } finally {
      setTestingLoading(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto p-6 min-h-screen flex flex-col">
      <header className="mb-8">
        <h1 className="m-0 mb-1 text-2xl font-semibold tracking-tight">Rulebot</h1>
        <p className="m-0 text-zinc-400 text-[0.95rem]">Create delivery routing rules in plain English</p>
      </header>

      {!conversation ? (
        <div className="flex flex-col gap-4 mt-8">
          <label className="flex flex-col gap-1.5 text-sm text-zinc-400">
            Organization ID
            <input
              type="text"
              value={orgId}
              onChange={(e) => setOrgId(e.target.value)}
              placeholder="e.g. 000000000000000000000001"
              disabled={loading}
              className="input"
            />
          </label>
          <button
            onClick={startConversation}
            disabled={loading}
            className="btn-primary"
          >
            {loading ? "Starting…" : "Start conversation"}
          </button>
          {error && <p className="text-error">{error}</p>}
        </div>
      ) : (
        <>
          <div className="flex-1 flex flex-col min-h-0">
            <div className="mb-3">
              <button
                onClick={handlePreviewRule}
                disabled={loading || generatingRule || messages.length === 0}
                className="btn-secondary"
              >
                {generatingRule ? "Generating…" : "Preview rule"}
              </button>
            </div>
            <div className="flex-1 overflow-y-auto py-2 flex flex-col gap-4">
              {messages.length === 0 && (
                <p className="text-muted">
                  Say what rule you want, e.g. “Route expensive orders to DoorDash”
                </p>
              )}
              {messages.map((msg, i) => (
                <div
                  key={i}
                  className={`flex flex-col gap-1 max-w-[90%] ${msg.role === "user" ? "self-end items-end" : "self-start"}`}
                >
                  <span className="chat-role">
                    {msg.role === "user" ? "You" : "Rulebot"}
                  </span>
                  <div
                    className={msg.role === "user" ? "chat-user" : "chat-assistant"}
                  >
                    {msg.content}
                  </div>
                </div>
              ))}
              {loading && (
                <div className="flex flex-col gap-1 max-w-[90%] self-start">
                  <span className="chat-role">Rulebot</span>
                  <div className="chat-assistant text-zinc-500">
                    …
                  </div>
                </div>
              )}
            </div>
            <div className="flex gap-3 py-4 border-t border-zinc-800 mt-auto">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Type your message…"
                rows={2}
                disabled={loading}
                className="textarea"
              />
              <button
                onClick={handleSend}
                disabled={loading || !input.trim()}
                className="btn-send"
              >
                Send
              </button>
            </div>
            {error && <p className="text-error-inline">{error}</p>}
            {successMessage && (
              <p className="text-success">{successMessage}</p>
            )}
          </div>

          {rulePreview && (
            <div className="mt-6 card-padded">
              <h3 className="section-title">Rule preview</h3>
              {!rulePreview.valid ? (
                <>
                  <p className="text-error">
                    {rulePreview.errors?.length
                      ? rulePreview.errors.join(". ")
                      : "Could not generate a valid rule."}
                  </p>
                  <button
                    onClick={handleCancelPreview}
                    className="mt-2 btn-secondary"
                  >
                    Close
                  </button>
                </>
              ) : (
                <>
                  {rulePreview.name && (
                    <p className="font-semibold m-0 mb-2">{rulePreview.name}</p>
                  )}
                  {rulePreview.explanation && (
                    <p className="m-0 mb-4 text-zinc-400 text-[0.95rem] leading-relaxed">
                      {rulePreview.explanation}
                    </p>
                  )}
                  {rulePreview.usedPaths && rulePreview.usedPaths.length > 0 && (
                    <p className="m-0 mb-4 text-xs text-zinc-500">
                      Fields used: {rulePreview.usedPaths.join(", ")}
                    </p>
                  )}
                  <div className="flex gap-3 mt-4">
                    <button
                      onClick={handleConfirmRule}
                      disabled={savingRule}
                      className="btn-primary"
                    >
                      {savingRule ? "Saving…" : "Confirm & save"}
                    </button>
                    <button
                      onClick={handleCancelPreview}
                      disabled={savingRule}
                      className="btn-secondary"
                    >
                      Cancel
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          <div className="mt-8 pt-6 border-t border-zinc-800">
            <h3 className="section-title">Saved rules</h3>
            {rules.length === 0 ? (
              <p className="text-muted">
                No rules yet. Create one via the chat above.
              </p>
            ) : (
              <ul className="list-none m-0 p-0 flex flex-col gap-3">
                {rules.map((r) => (
                  <li
                    key={r.id}
                    className="rule-item"
                  >
                    <div>
                      <strong className="mr-2">{r.name}</strong>
                      <span className="text-xs text-zinc-500 mr-2">{r.ruleType}</span>
                      {r.enabled ? (
                        <span className="rule-badge-enabled">
                          On
                        </span>
                      ) : (
                        <span className="rule-badge">
                          Off
                        </span>
                      )}
                    </div>
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleOpenTest(r)}
                        className="btn-secondary"
                        title="Test rule with custom values"
                      >
                        Test
                      </button>
                      <button
                        onClick={() => handleDeleteRule(r.id)}
                        className="btn-danger"
                        title="Delete rule"
                      >
                        Delete
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {testingRule && (
            <div className="mt-6 card-padded">
              <h3 className="section-title">Test rule: {testingRule.name}</h3>
              <p className="m-0 mb-4 text-sm text-zinc-400">
                {testTemplate?.fields?.some((f) => f.inputType === "dollars")
                  ? "Enter values below to see how this rule would behave. Use dollars for amounts (e.g. 200 for $200)."
                  : "Enter values below to see how this rule would behave."}
              </p>
              {testingLoading && !testTemplate ? (
                <p className="text-zinc-500">Loading…</p>
              ) : testTemplate && testTemplate.fields.length > 0 ? (
                <div className="flex flex-col gap-4 mb-4">
                  {testTemplate.fields.map((field) => (
                    <label key={field.path} className="flex flex-col gap-1.5">
                      <span className="text-sm text-zinc-300">{field.label}</span>
                      {field.inputType === "select" ? (
                        <select
                          value={String(testFormValues[field.path] ?? field.defaultValue)}
                          onChange={(e) =>
                            setTestFormValues((prev) => ({ ...prev, [field.path]: e.target.value }))
                          }
                          className="input"
                        >
                          {field.options?.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      ) : field.inputType === "checkbox" ? (
                        <input
                          type="checkbox"
                          checked={Boolean(testFormValues[field.path] ?? field.defaultValue)}
                          onChange={(e) =>
                            setTestFormValues((prev) => ({ ...prev, [field.path]: e.target.checked }))
                          }
                          className="w-4 h-4"
                        />
                      ) : (
                        <input
                          type={field.inputType === "dollars" || field.inputType === "number" ? "number" : "text"}
                          value={String(testFormValues[field.path] ?? field.defaultValue ?? "")}
                          onChange={(e) => {
                            const v = field.inputType === "number" || field.inputType === "dollars"
                              ? (e.target.value === "" ? 0 : parseFloat(e.target.value) || 0)
                              : e.target.value;
                            setTestFormValues((prev) => ({ ...prev, [field.path]: v }));
                          }}
                          className="input"
                          placeholder={field.inputType === "dollars" ? "e.g. 200" : ""}
                          step={field.inputType === "dollars" ? 1 : undefined}
                          min={field.inputType === "dollars" || field.inputType === "number" ? 0 : undefined}
                        />
                      )}
                      {field.hint && (
                        <span className="text-xs text-zinc-500">{field.hint}</span>
                      )}
                    </label>
                  ))}
                </div>
              ) : testTemplate && testTemplate.fields.length === 0 ? (
                <p className="text-zinc-500 mb-4">No fields to edit for this rule.</p>
              ) : null}
              {testError && <p className="text-error mb-2">{testError}</p>}
              {testResult && (
                <div className="mb-4 p-3 rounded-lg bg-zinc-800 border border-zinc-700 text-sm">
                  <p className="m-0 font-semibold">
                    {testResult.matched ? (
                      <span className="text-green-400">✓ Matched</span>
                    ) : (
                      <span className="text-zinc-500">No match</span>
                    )}
                  </p>
                  {testResult.selectedProvider != null && (
                    <p className="m-0 mt-1">Provider: {String(testResult.selectedProvider)}</p>
                  )}
                  {testResult.selectedQuote != null && testResult.selectedQuote !== undefined && (
                    <p className="m-0 mt-1">Quote: {JSON.stringify(testResult.selectedQuote)}</p>
                  )}
                  {testResult.result != null && !testResult.selectedProvider && !testResult.selectedQuote && (
                    <p className="m-0 mt-1">Result: {JSON.stringify(testResult.result)}</p>
                  )}
                  <p className="m-0 mt-2 text-zinc-500 text-xs">{testResult.reason}</p>
                </div>
              )}
              <div className="flex gap-2">
                <button
                  onClick={handleRunTest}
                  disabled={testingLoading || !testTemplate}
                  className="btn-primary"
                >
                  {testingLoading ? "Running…" : "Run test"}
                </button>
                <button
                  onClick={handleCloseTest}
                  disabled={testingLoading}
                  className="btn-secondary"
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default App;
