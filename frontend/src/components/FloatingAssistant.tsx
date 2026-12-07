"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowRight, Bot, MessageCircle, Send, Sparkles, X } from "lucide-react";
import { chatWithGuide } from "@/lib/api";

type GuideReply = {
  text: string;
  href?: string;
  linkLabel?: string;
};

type ChatMessage = GuideReply & {
  id: string;
  role: "assistant" | "user";
};

type GuideLink = {
  matches: RegExp;
  href: string;
  linkLabel: string;
};

const QUICK_PROMPTS = [
  "How do I get started?",
  "What can MarketMind do?",
  "How do approvals work?",
];

const GUIDE_LINKS: GuideLink[] = [
  { matches: /\b(start|started|begin|onboard|setup|profile)\b/i, href: "/", linkLabel: "Open command center" },
  { matches: /\b(research|market|competitor|trend|evidence|source)\b/i, href: "/research", linkLabel: "Open market intelligence" },
  { matches: /\b(audience|persona|customer|segment)\b/i, href: "/audience", linkLabel: "Open Audience Studio" },
  { matches: /\b(strategy|growth|channel|positioning)\b/i, href: "/strategy", linkLabel: "Open Growth Strategy" },
  { matches: /\b(budget|spend|allocation|money)\b/i, href: "/budget", linkLabel: "Open Budget Planner" },
  { matches: /\b(campaign|creative|draft|ad copy)\b/i, href: "/campaigns", linkLabel: "Open Campaign Studio" },
  { matches: /\b(approval|approve|publish|launch|human review)\b/i, href: "/approvals", linkLabel: "Open Approval Center" },
  { matches: /\b(analytics|performance|metrics|results|csv)\b/i, href: "/analytics", linkLabel: "Open Performance Analytics" },
  { matches: /\b(connect|integration|meta|linkedin|google|account|ads platform)\b/i, href: "/integrations", linkLabel: "Open Ad Connections" },
  { matches: /\b(what can|what does|marketmind|features|this tool)\b/i, href: "/research", linkLabel: "Explore market intelligence" },
];

function getGuideLink(question: string): Pick<GuideReply, "href" | "linkLabel"> {
  const link = GUIDE_LINKS.find(({ matches }) => matches.test(question));
  return link ? { href: link.href, linkLabel: link.linkLabel } : {};
}

export function FloatingAssistant() {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      role: "assistant",
      text: "Hi! I’m your MarketMind guide. Ask me how to use this workspace, or choose a topic below.",
    },
  ]);
  const messageListRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextId = useRef(0);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const messageList = messageListRef.current;
    if (messageList) messageList.scrollTop = messageList.scrollHeight;
  }, [open, messages, isSending, error]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  async function sendMessage(value: string) {
    const question = value.trim();
    if (!question || isSending) return;

    const userMessage: ChatMessage = {
      id: `user-${++nextId.current}`,
      role: "user",
      text: question,
    };
    const history = messages
      .filter((message) => message.id !== "welcome")
      .slice(-8)
      .map(({ role, text }) => ({ role, content: text.slice(0, 500) }));

    setDraft("");
    setError("");
    setIsSending(true);
    setMessages((current) => [...current, userMessage]);

    try {
      const { answer } = await chatWithGuide(question, history);
      const assistantMessage: ChatMessage = {
        id: `assistant-${++nextId.current}`,
        role: "assistant",
        text: answer,
        ...getGuideLink(question),
      };
      setMessages((current) => [...current, assistantMessage]);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The local AI guide could not respond.");
    } finally {
      setIsSending(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(draft);
  }

  return (
    <div className="marketmind-assistant fixed bottom-4 right-4 z-[60] flex flex-col items-end gap-3 sm:bottom-6 sm:right-6">
      {open && (
        <section
          id="marketmind-guide-panel"
          className="assistant-panel glass-surface flex flex-col overflow-hidden rounded-2xl"
          role="dialog"
          aria-modal="false"
          aria-labelledby="marketmind-guide-title"
        >
          <header className="assistant-header flex items-center justify-between gap-3 px-4 py-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="assistant-avatar flex h-9 w-9 shrink-0 items-center justify-center rounded-xl">
                <Sparkles className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <h2 id="marketmind-guide-title" className="truncate text-sm font-semibold text-white">
                  MarketMind Guide
                </h2>
                <p className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-400">
                  <span className="h-1.5 w-1.5 rounded-full bg-teal-300" />
                  Local AI guide
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="assistant-close flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:text-white"
              aria-label="Close guide"
            >
              <X className="h-4 w-4" />
            </button>
          </header>

          <div
            ref={messageListRef}
            className="assistant-messages flex-1 space-y-3 overflow-y-auto px-4 py-4"
            role="log"
            aria-live="polite"
            aria-relevant="additions"
            aria-busy={isSending}
          >
            {messages.map((message) => (
              <div
                key={message.id}
                className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div className={`assistant-bubble ${message.role === "user" ? "assistant-bubble-user" : "assistant-bubble-guide"}`}>
                  <p>{message.text}</p>
                  {message.href && message.linkLabel && (
                    <Link href={message.href} className="assistant-link mt-2 inline-flex items-center gap-1.5">
                      {message.linkLabel}
                      <ArrowRight className="h-3 w-3" />
                    </Link>
                  )}
                </div>
              </div>
            ))}
            {messages.length === 1 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void sendMessage(prompt)}
                    disabled={isSending}
                    className="assistant-prompt rounded-full px-3 py-1.5 text-left text-[10px] text-slate-300 transition disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            )}
            {isSending && (
              <div className="flex justify-start">
                <div className="assistant-bubble assistant-bubble-guide assistant-typing" role="status">
                  Thinking...
                </div>
              </div>
            )}
          </div>

          {error && (
            <p className="assistant-error mx-3 mb-2 rounded-lg px-3 py-2 text-[10px] leading-relaxed" role="alert">
              {error}
            </p>
          )}

          <form onSubmit={handleSubmit} className="assistant-form flex items-center gap-2 p-3">
            <label htmlFor="marketmind-guide-input" className="sr-only">Ask the MarketMind guide</label>
            <input
              ref={inputRef}
              id="marketmind-guide-input"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={500}
              disabled={isSending}
              placeholder="Ask how something works..."
              className="assistant-input min-w-0 flex-1 rounded-xl px-3 py-2.5 text-xs text-white outline-none placeholder:text-slate-500"
            />
            <button
              type="submit"
              disabled={!draft.trim() || isSending}
              className="assistant-send flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition disabled:cursor-not-allowed disabled:opacity-40"
              aria-label="Send message"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        onClick={() => setOpen((current) => !current)}
        className="assistant-launcher flex h-12 items-center gap-2 rounded-full px-4 text-sm font-semibold transition"
        aria-label={open ? "Close MarketMind guide" : "Open MarketMind guide"}
        aria-expanded={open}
        aria-controls="marketmind-guide-panel"
      >
        {open ? <X className="h-4 w-4" /> : <MessageCircle className="h-4 w-4" />}
        <span>{open ? "Close" : "Ask guide"}</span>
        {!open && <Bot className="h-4 w-4 opacity-75" />}
      </button>
    </div>
  );
}
