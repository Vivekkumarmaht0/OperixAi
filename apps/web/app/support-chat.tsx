"use client";

import Link from "next/link";
import { ArrowUp, MessageCircle, RotateCcw, X } from "lucide-react";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import "./support-chat.css";

const topics = [
  {
    prompt: "How do I build an agent?",
    match:
      /\b(agent|agents|chatbot|widget|publish|knowledge|faq|faqs|upload|document|documents|deploy)\b/i,
    reply:
      "1. Open Agent Studio and add your website, a document, or FAQs under Business knowledge. Review which information your agent can share.\n2. In Agent setup, write a greeting and explain what the agent should do when it can’t answer.\n3. In Playground, ask the questions your customers ask most often. Check the answers before publishing, then choose Install website widget to copy the code for your site.",
    href: "/docs#first-agent",
    label: "Read the agent setup guide",
  },
  {
    prompt: "What plans are available?",
    match:
      /\b(plan|plans|price|prices|pricing|cost|costs|how much|pay|payment|checkout|billing|subscription|trial|weekly|monthly|yearly)\b/i,
    reply:
      "Operix subscriptions are priced per business workspace. Choose Weekly, Monthly, or Yearly on the pricing page, then compare the amount charged, included AI replies, and active agent limits.\n\nA yearly plan charges upfront and refreshes its reply allowance each month. Select a plan to review the amount and billing interval before you pay.",
    href: "/pricing",
    label: "Compare plans",
  },
  {
    prompt: "How do I sign in?",
    match:
      /\b(sign[ -]?in|sign[ -]?up|log[ -]?in|log[ -]?on|register|account|google|verification)\b/i,
    reply:
      "Open Sign in and use the email you registered with. If you just created an account, follow the verification link in your inbox before signing in.\n\nIf the link is missing, check your spam folder. If you can’t remember your password, choose Forgot password on the sign-in page.",
    href: "/login",
    label: "Open sign in",
  },
] as const;

const answers = [
  {
    match: /\b(refund|refunds|cancel|cancellation|charged twice)\b/i,
    reply:
      "Workspace owners can review their subscription and manage renewal in Billing after signing in. For a refund question or an unexpected charge, use the Operix contact page.",
    href: "/contact",
    label: "Contact Operix",
  },
  {
    match: /\b(password|forgot|reset|locked out)\b/i,
    reply:
      "1. Open Forgot password and enter the email you used for Operix.\n2. Check your inbox and spam folder for the reset link.\n3. Open the link, set a new password, and return to Sign in. If the link has expired, request a fresh one.",
    href: "/forgot-password",
    label: "Reset your password",
  },
  {
    match:
      /\b(whatsapp|instagram|facebook|shopify|integration|integrations|connect)\b/i,
    reply:
      "The Integrations page shows which tools you can use and which are planned. Website chat is available through the Operix website widget.",
    href: "/integrations",
    label: "Check integration availability",
  },
  {
    match: /\b(human|contact|person|support|help desk)\b/i,
    reply: "The Operix contact page lists the available ways to get help.",
    href: "/contact",
    label: "Contact Operix",
  },
  {
    match: /\b(erix)\b/i,
    reply:
      "Erix is the assistant inside the signed-in AI Workspace. It helps eligible workspace owners set up agents, answer Operix questions, and manage their agents.",
    href: "/app/ai-workspace",
    label: "Open Erix",
  },
  ...topics,
  {
    match: /\b(operix|features|what can you do)\b/i,
    reply:
      "Operix lets business owners create website agents that answer customer questions from approved business information and collect follow-up requests with consent.",
    href: "/features",
    label: "Explore Operix features",
  },
] as const;

const unknown = {
  reply:
    "I’m not sure about that. You can ask me about setting up an agent, choosing a plan, or signing in. For something else, contact Operix for help.",
  href: "/contact",
  label: "Get more help",
};

type Turn = {
  id: number;
  question: string;
  answer: typeof unknown | null;
};

export function SupportChat() {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const sequence = useRef(0);
  const replyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open, setOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);

  useEffect(() => {
    if (transcript.current && open) {
      transcript.current.scrollTop = transcript.current.scrollHeight;
    }
  }, [turns, open]);

  useEffect(
    () => () => {
      if (replyTimer.current !== null) clearTimeout(replyTimer.current);
    },
    [],
  );
  const thinking = turns.at(-1)?.answer === null;

  function ask(
    text: string,
    answer = answers.find(({ match }) => match.test(text)) ?? unknown,
  ) {
    const value = text.trim();
    if (!value || replyTimer.current !== null) return;
    const turn = { id: sequence.current++, question: value, answer: null };
    setTurns((previous) => [...previous.slice(-19), turn]);
    replyTimer.current = setTimeout(() => {
      setTurns((previous) =>
        previous.map((item) =>
          item.id === turn.id ? { ...item, answer } : item,
        ),
      );
      replyTimer.current = null;
    }, 650);
    setQuestion("");
    input.current?.focus();
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    ask(question);
  }

  return (
    <>
      <button
        className="ori-launcher primary"
        type="button"
        aria-controls={id}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          dialog.current?.showModal();
          setOpen(true);
        }}
      >
        <MessageCircle size={20} aria-hidden="true" /> Ask Ori
      </button>
      <dialog
        id={id}
        ref={dialog}
        className="ori-dialog"
        data-option-dialog
        aria-labelledby={id + "-title"}
        onClose={() => setOpen(false)}
      >
        <div className="ori-panel">
          <header className="ori-heading">
            <div>
              <h2 id={id + "-title"}>Ori</h2>
              <p>Operix help chatbot</p>
            </div>
            <button
              type="button"
              aria-label="Clear Ori conversation"
              disabled={!turns.length && !question}
              onClick={() => {
                if (replyTimer.current !== null)
                  clearTimeout(replyTimer.current);
                replyTimer.current = null;
                setTurns([]);
                setQuestion("");
                input.current?.focus();
              }}
            >
              <RotateCcw size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Close Ori"
              onClick={() => dialog.current?.close()}
            >
              <X size={20} aria-hidden="true" />
            </button>
          </header>
          <div
            ref={transcript}
            className="ori-transcript"
            role="log"
            aria-label="Ori conversation"
            tabIndex={0}
          >
            <p className="ori-message">
              Hi, I’m Ori. Ask me how to use Operix, compare plans, or get into
              your workspace.
            </p>
            {turns.map((turn) => (
              <div className="ori-turn" key={turn.id}>
                <p className="ori-message ori-question">
                  <strong>You</strong>
                  {turn.question}
                </p>
                {turn.answer ? (
                  <div className="ori-message">
                    <strong>Ori</strong>
                    <p className="ori-reply">{turn.answer.reply}</p>
                    <Link
                      href={turn.answer.href}
                      onClick={() => dialog.current?.close()}
                    >
                      {turn.answer.label}
                    </Link>
                  </div>
                ) : (
                  <p className="ori-message" role="status">
                    Thinking…
                  </p>
                )}
              </div>
            ))}
          </div>
          {!turns.length && (
            <div className="ori-prompts" aria-label="Common questions">
              {topics.map((topic) => (
                <button
                  key={topic.prompt}
                  type="button"
                  onClick={() => ask(topic.prompt, topic)}
                >
                  {topic.prompt}
                </button>
              ))}
            </div>
          )}
          <form className="ori-form" onSubmit={submit}>
            <label htmlFor={id + "-question"}>Ask about Operix</label>
            <div>
              <input
                ref={input}
                id={id + "-question"}
                placeholder="Type your question"
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                maxLength={320}
                autoComplete="off"
                required
              />
              <button
                className="primary"
                type="submit"
                aria-label="Send question to Ori"
                disabled={thinking || !question.trim()}
              >
                <ArrowUp size={20} aria-hidden="true" />
              </button>
            </div>
          </form>
        </div>
      </dialog>
    </>
  );
}
