import { useState, useRef, useEffect } from "react";
import { api } from "@/lib/api";
import { Send, Sparkles } from "lucide-react";
import { apiErr } from "@/lib/format";

const SUGGESTIONS = [
  "How much did I spend on food last month?",
  "What is my largest expense this month?",
  "How much can I safely spend this month?",
  "What subscriptions am I paying for?",
  "How long can I live on my savings?",
];

export default function Assistant() {
  const [messages, setMessages] = useState([
    { id: "welcome", role: "assistant", text: "Hi! I'm Atlas, your finance assistant. Ask me anything about your money." },
  ]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const send = async (txt) => {
    const text = (txt ?? input).trim();
    if (!text || busy) return;
    setInput("");
    const userId = `u_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    setMessages((m) => [...m, { id: userId, role: "user", text }]);
    setBusy(true);
    try {
      const { data } = await api.post("/ai/chat", { message: text });
      const aId = `a_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setMessages((m) => [...m, { id: aId, role: "assistant", text: data.reply }]);
    } catch (err) {
      const aId = `a_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setMessages((m) => [...m, { id: aId, role: "assistant", text: `Sorry — ${apiErr(err)}` }]);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-9rem)] max-w-3xl mx-auto">
      <div>
        <h1 className="font-display text-3xl font-bold flex items-center gap-2">
          <Sparkles size={22} /> Ask Atlas
        </h1>
        <p className="text-sm text-muted-foreground">Powered by Claude Sonnet 4.5 — context-aware on your data.</p>
      </div>

      <div className="flex-1 overflow-y-auto py-6 space-y-4">
        {messages.map((m, i) => (
          <div key={m.id} className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            <div
              className={`max-w-[85%] px-4 py-3 rounded-3xl ${
                m.role === "user"
                  ? "bg-foreground text-background rounded-br-md"
                  : "glass rounded-bl-md"
              }`}
              data-testid={`msg-${m.role}-${i}`}
            >
              <div className="text-sm whitespace-pre-wrap leading-relaxed">{m.text}</div>
            </div>
          </div>
        ))}
        {busy && (
          <div className="flex justify-start">
            <div className="glass max-w-[85%] px-4 py-3 rounded-3xl rounded-bl-md">
              <div className="flex gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-foreground/40 animate-bounce" style={{ animationDelay: "0ms" }} />
                <span className="w-1.5 h-1.5 rounded-full bg-foreground/40 animate-bounce" style={{ animationDelay: "120ms" }} />
                <span className="w-1.5 h-1.5 rounded-full bg-foreground/40 animate-bounce" style={{ animationDelay: "240ms" }} />
              </div>
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {messages.length <= 1 && (
        <div className="flex gap-2 flex-wrap pb-3">
          {SUGGESTIONS.map((s) => (
            <button
              key={s} onClick={() => send(s)} disabled={busy}
              className="text-xs px-3 py-2 rounded-full border border-border hover:bg-foreground/5 transition"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={(e) => { e.preventDefault(); send(); }}
        className="glass rounded-full p-2 flex items-center gap-2"
      >
        <input
          value={input} onChange={(e) => setInput(e.target.value)}
          placeholder="Ask about your money…"
          data-testid="ai-input"
          className="flex-1 bg-transparent px-4 py-2 focus:outline-none"
        />
        <button
          type="submit" disabled={busy || !input.trim()}
          data-testid="ai-send-btn"
          className="w-9 h-9 rounded-full bg-foreground text-background flex items-center justify-center disabled:opacity-40"
        >
          <Send size={15} />
        </button>
      </form>
    </div>
  );
}
