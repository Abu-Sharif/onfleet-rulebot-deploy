import { useState, useEffect, useCallback } from "react";
import {
  createConversation,
  sendMessage,
  generateRuleFromConversation,
  createRule,
  getRules,
  deleteRule,
  type Message,
  type Conversation,
  type RulePreview,
  type Rule,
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
                  {rulePreview.sampleResults && rulePreview.sampleResults.length > 0 && (
                    <div className="mb-4 text-sm text-zinc-400">
                      <span>Sample results:</span>
                      <ul className="my-1 ml-5 p-0 list-disc">
                        {rulePreview.sampleResults.map((s, i) => (
                          <li key={i}>
                            {s.contextSummary} → {String(s.result)}
                          </li>
                        ))}
                      </ul>
                    </div>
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
                    <button
                      onClick={() => handleDeleteRule(r.id)}
                      className="btn-danger"
                      title="Delete rule"
                    >
                      Delete
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </div>
  );
}

export default App;
