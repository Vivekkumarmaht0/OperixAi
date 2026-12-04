"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { WidgetSession } from "../../../../../packages/contracts/client";

type Turn = { kind: "customer" | "agent"; body: string; sources?: string[] };

export type WidgetDemo = Pick<WidgetSession, "agent_name" | "greeting"> & {
  fallback: string;
};

export function WidgetChat({
  session,
  demo,
  playback,
  onDemoInteraction,
}:
  | {
      session: WidgetSession;
      demo?: never;
      playback?: never;
      onDemoInteraction?: never;
    }
  | {
      session?: never;
      demo: WidgetDemo;
      playback: {
        turns: readonly Turn[];
        visibleCount: number;
        playing: boolean;
      };
      onDemoInteraction: () => void;
    }) {
  const display = session ?? demo;
  const Container = session ? "main" : "section";
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [leadOpen, setLeadOpen] = useState(false);
  const [leadSent, setLeadSent] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const pending = useRef<{ message: string; key: string } | null>(null);
  const conversation = useRef<HTMLDivElement>(null);
  const [retryPending, setRetryPending] = useState(false);
  const sampleCount = playback?.visibleCount ?? 0;
  const demoTyping = playback?.playing && sampleCount % 2 === 1;

  useEffect(() => {
    const log = conversation.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [turns, busy, sampleCount, demoTyping]);

  async function send(event?: FormEvent) {
    event?.preventDefault();
    if (busy) return;
    if (!session) {
      const question = draft.trim();
      if (!question) return;
      onDemoInteraction();
      const sampleIndex = playback.turns.findIndex(
        (turn) =>
          turn.kind === "customer" &&
          turn.body.toLowerCase() === question.toLowerCase(),
      );
      setTurns((items) => [
        ...items.slice(-18),
        { kind: "customer", body: question },
        {
          kind: "agent",
          body:
            sampleIndex === -1
              ? demo.fallback
              : playback.turns[sampleIndex + 1].body,
        },
      ]);
      setDraft("");
      return;
    }
    const next = pending.current ?? {
      message: draft.trim(),
      key: crypto.randomUUID(),
    };
    if (!next.message) return;
    if (!pending.current) {
      pending.current = next;
      setRetryPending(true);
      setTurns((items) => [...items, { kind: "customer", body: next.message }]);
      setDraft("");
    }
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/widget", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operation: "message",
          token: session.token,
          ...next,
        }),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error ?? "Could not send the message.");
      setTurns((items) => [
        ...items,
        { kind: "agent", body: result.answer, sources: result.sources },
      ]);
      pending.current = null;
      setRetryPending(false);
      if (result.handoff_requested) setLeadOpen(true);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not send the message.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function sendLead(event: FormEvent) {
    event.preventDefault();
    if (!session || busy || !consent) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/widget", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          operation: "lead",
          token: session.token,
          name,
          email,
          consent,
          requirement:
            turns.findLast((item) => item.kind === "customer")?.body ?? "",
        }),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error ?? "Could not send your details.");
      setLeadSent(true);
      setLeadOpen(false);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not send your details.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Container className="widget-shell" aria-label="Business AI chat">
      <header className="widget-head">
        <span className="widget-mark" aria-hidden="true" />
        <div>
          <strong>{display.agent_name}</strong>
          <small>Business AI assistant</small>
        </div>
      </header>
      <div
        className="widget-conversation"
        ref={conversation}
        role="log"
        aria-live={playback?.playing ? "off" : "polite"}
        aria-label="Conversation"
      >
        <p className="widget-bubble agent">{display.greeting}</p>
        {playback?.turns.slice(0, sampleCount).map((turn, index) => (
          <div
            key={`sample-${index}`}
            className={`widget-turn ${turn.kind} op-widget-demo-turn`}
          >
            <p className={`widget-bubble ${turn.kind}`}>{turn.body}</p>
          </div>
        ))}
        {turns.map((turn, index) => (
          <div key={index} className={`widget-turn ${turn.kind}`}>
            <p className={`widget-bubble ${turn.kind}`}>{turn.body}</p>
            {turn.sources?.length ? (
              <small>Sources: {turn.sources.join(", ")}</small>
            ) : null}
          </div>
        ))}
        {((busy && !leadOpen) || demoTyping) && (
          <p className="widget-typing" role={demoTyping ? undefined : "status"}>
            Preparing a reply…
          </p>
        )}
      </div>
      {error && (
        <div className="widget-error-inline" role="alert">
          {error}
          {retryPending && (
            <button type="button" onClick={() => void send()} disabled={busy}>
              Retry message
            </button>
          )}
        </div>
      )}
      {leadSent && (
        <p className="widget-success" role="status">
          Your details were sent to this business.
        </p>
      )}
      {leadOpen && !leadSent ? (
        <form className="widget-lead" onSubmit={sendLead}>
          <strong>Request a follow-up</strong>
          <p>
            Share your details only if you want this business to contact you.
          </p>
          <label>
            Name
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              required
              maxLength={120}
            />
          </label>
          <label>
            Email
            <input
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
              maxLength={255}
            />
          </label>
          <label className="widget-consent">
            <input
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
              required
            />{" "}
            I agree to share my details with this business for this enquiry.
          </label>
          <button disabled={busy || !consent}>Send my details</button>
        </form>
      ) : (
        <div className="widget-bottom">
          {session &&
            turns.some((item) => item.kind === "customer") &&
            !leadSent && (
              <button
                type="button"
                className="widget-contact"
                onClick={() => setLeadOpen(true)}
              >
                Ask for a human follow-up
              </button>
            )}
          <form onSubmit={send}>
            <label className="widget-sr-only" htmlFor="widget-message">
              Message
            </label>
            <input
              id="widget-message"
              value={draft}
              onFocus={onDemoInteraction}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={1000}
              placeholder="Ask about this business…"
              disabled={busy || retryPending}
            />
            <button
              disabled={busy || retryPending || !draft.trim()}
              aria-label="Send message"
            >
              Send
            </button>
          </form>
        </div>
      )}
      <footer className="widget-privacy">
        AI can make mistakes. Avoid sharing sensitive information. Contact
        details are sent only with your consent.
      </footer>
    </Container>
  );
}
