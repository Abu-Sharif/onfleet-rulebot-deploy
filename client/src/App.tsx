import { useState } from "react";
import { createConversation, sendMessage, type Message, type Conversation } from "./api";
import "./App.css";

const DEFAULT_ORG_ID = "000000000000000000000001";

function App() {
  const [orgId, setOrgId] = useState(DEFAULT_ORG_ID);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startConversation = async () => {
    setError(null);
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
        <div className="chat-section">
          <div className="chat-messages">
            {messages.length === 0 && (
              <p className="placeholder">Say what rule you want, e.g. “Route expensive orders to DoorDash”</p>
            )}
            {messages.map((msg, i) => (
              <div key={i} className={`message message--${msg.role}`}>
                <span className="message-role">{msg.role === "user" ? "You" : "Rulebot"}</span>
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
        </div>
      )}
    </div>
  );
}

export default App;
