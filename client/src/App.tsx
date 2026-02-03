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
import "./App.css";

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
    <div className="app">
      <header className="header">
        <h1>Rulebot</h1>
        <p className="tagline">Create delivery routing rules in plain English</p>
      </header>

      {!conversation ? (
        <div className="start-section">
          <label className="org-label">
            Organization ID
            <input
              type="text"
              value={orgId}
              onChange={(e) => setOrgId(e.target.value)}
              placeholder="e.g. 000000000000000000000001"
              disabled={loading}
            />
          </label>
          <button onClick={startConversation} disabled={loading} className="btn btn-primary">
            {loading ? "Starting…" : "Start conversation"}
          </button>
          {error && <p className="error">{error}</p>}
        </div>
      ) : (
        <>
          <div className="chat-section">
            <div className="chat-actions">
              <button
                onClick={handlePreviewRule}
                disabled={loading || generatingRule || messages.length === 0}
                className="btn btn-secondary"
              >
                {generatingRule ? "Generating…" : "Preview rule"}
              </button>
            </div>
            <div className="chat-messages">
              {messages.length === 0 && (
                <p className="placeholder">
                  Say what rule you want, e.g. “Route expensive orders to DoorDash”
                </p>
              )}
              {messages.map((msg, i) => (
                <div key={i} className={`message message--${msg.role}`}>
                  <span className="message-role">
                    {msg.role === "user" ? "You" : "Rulebot"}
                  </span>
                  <div className="message-content">{msg.content}</div>
                </div>
              ))}
              {loading && (
                <div className="message message--assistant">
                  <span className="message-role">Rulebot</span>
                  <div className="message-content typing">…</div>
                </div>
              )}
            </div>
            <div className="chat-input-row">
              <textarea
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Type your message…"
                rows={2}
                disabled={loading}
                className="chat-input"
              />
              <button
                onClick={handleSend}
                disabled={loading || !input.trim()}
                className="btn btn-send"
              >
                Send
              </button>
            </div>
            {error && <p className="error inline-error">{error}</p>}
            {successMessage && (
              <p className="success inline-success">{successMessage}</p>
            )}
          </div>

          {rulePreview && (
            <div className="preview-panel">
              <h3>Rule preview</h3>
              {!rulePreview.valid ? (
                <>
                  <p className="error">
                    {rulePreview.errors?.length
                      ? rulePreview.errors.join(". ")
                      : "Could not generate a valid rule."}
                  </p>
                  <button onClick={handleCancelPreview} className="btn btn-secondary">
                    Close
                  </button>
                </>
              ) : (
                <>
                  {rulePreview.name && (
                    <p className="preview-name">{rulePreview.name}</p>
                  )}
                  {rulePreview.explanation && (
                    <p className="preview-explanation">{rulePreview.explanation}</p>
                  )}
                  {rulePreview.sampleResults && rulePreview.sampleResults.length > 0 && (
                    <div className="preview-samples">
                      <span>Sample results:</span>
                      <ul>
                        {rulePreview.sampleResults.map((s, i) => (
                          <li key={i}>
                            {s.contextSummary} → {String(s.result)}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <div className="preview-actions">
                    <button
                      onClick={handleConfirmRule}
                      disabled={savingRule}
                      className="btn btn-primary"
                    >
                      {savingRule ? "Saving…" : "Confirm & save"}
                    </button>
                    <button
                      onClick={handleCancelPreview}
                      disabled={savingRule}
                      className="btn btn-secondary"
                    >
                      Cancel
                    </button>
                  </div>
                </>
              )}
            </div>
          )}

          <div className="rules-section">
            <h3>Saved rules</h3>
            {rules.length === 0 ? (
              <p className="placeholder">No rules yet. Create one via the chat above.</p>
            ) : (
              <ul className="rules-list">
                {rules.map((r) => (
                  <li key={r.id} className="rule-item">
                    <div>
                      <strong>{r.name}</strong>
                      <span className="rule-type">{r.ruleType}</span>
                      {r.enabled ? (
                        <span className="rule-badge enabled">On</span>
                      ) : (
                        <span className="rule-badge">Off</span>
                      )}
                    </div>
                    <button
                      onClick={() => handleDeleteRule(r.id)}
                      className="btn btn-danger"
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
