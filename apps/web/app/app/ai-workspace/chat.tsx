"use client";

import { submitOnEnter } from "../../submit-on-enter";
import { useEffect, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUp,
  Check,
  Download,
  FileText,
  LoaderCircle,
  MessageSquare,
  MoreHorizontal,
  Plus,
  Sparkles,
  Copy,
} from "lucide-react";
import type {
  Conversation,
  Turn,
} from "../../../../../packages/contracts/client";
import { NavigationDrawer } from "../../navigation-drawer";
import { SidebarToggle } from "../../sidebar-toggle";
import { Brand } from "../../brand";
import { ErixReply, formatErixReply } from "./erix-reply";
import "../dashboard/overview.css";
import "./chat.css";

const prompts = [
  [
    "Build an AI agent",
    "Help me build an AI agent for my business. Ask what it should do, then help me prepare its name, greeting and instructions.",
  ],
  [
    "Operix questions",
    "How do I add FAQs, test my agent and publish it on my website?",
  ],
  [
    "Workspace report",
    "Generate a report of my workspace, active agents and current reply allowance.",
  ],
  ["Manage agents", "Show me my agents and their status."],
];

function saveText(text: string, filename: string) {
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function WorkspaceChat({
  workspace,
  name,
  conversations: initial,
  preview = false,
}: {
  workspace: string;
  name: string;
  conversations: Conversation[];
  preview?: boolean;
}) {
  const [conversations, setConversations] = useState(initial);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [conversation, setConversation] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [copied, setCopied] = useState("");
  const [historyAction, setHistoryAction] = useState<{
    kind: "rename" | "delete";
    item: Conversation;
  } | null>(null);
  const [historyError, setHistoryError] = useState("");
  const historyDialog = useRef<HTMLDialogElement>(null);
  const visible = conversations.filter((item) =>
    item.title.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const retry = useRef<{
    id: string;
    message: string;
    conversation: string;
  } | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const previewHistory = useRef(new Map<string, Turn[]>());

  useEffect(() => {
    if (historyAction) historyDialog.current?.showModal();
  }, [historyAction]);

  function bottom() {
    requestAnimationFrame(() =>
      end.current?.scrollIntoView({ behavior: "instant", block: "end" }),
    );
  }
  async function fetchHistory(id?: string): Promise<{
    conversations: Conversation[];
    turns: Turn[];
  }> {
    const response = await fetch(
      `/api/assistant?workspace=${workspace}${id ? `&conversation=${id}` : ""}`,
      { cache: "no-store" },
    );
    const payload = await response.json();
    if (!response.ok)
      throw new Error(payload.error ?? "Could not load your conversation.");
    return payload;
  }
  async function refresh(id?: string) {
    const history = await fetchHistory(id);
    setConversations(history.conversations);
    if (id) setTurns(history.turns);
  }
  async function open(id: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (!preview) await refresh(id);
      else setTurns(previewHistory.current.get(id) ?? []);
      setConversation(id);
      if (id !== conversation) setMessage("");
      retry.current = null;
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not load this conversation.",
      );
    } finally {
      setBusy(false);
    }
  }
  function start() {
    if (busy) return;
    setConversation(null);
    setTurns([]);
    setMessage("");
    setError("");

    retry.current = null;
  }
  async function send(text: string, retryId?: string) {
    const prompt = text.trim();
    if (!prompt || busy) return;
    const id = conversation ?? crypto.randomUUID();
    const key =
      retryId ??
      (retry.current?.message === prompt && retry.current.conversation === id
        ? retry.current.id
        : crypto.randomUUID());
    retry.current = { id: key, message: prompt, conversation: id };
    setConversation(id);
    setBusy(true);
    setError("");
    if (!retryId) setMessage("");
    const pending: Turn = {
      id: key,
      prompt,
      answer: null,
      state: "pending",
      proposal: null,
      action_completed: false,
      created_at: new Date().toISOString(),
    };
    setTurns((items) => [...items.filter((item) => item.id !== key), pending]);
    bottom();
    try {
      let result: Turn;
      if (preview) {
        result = {
          ...pending,
          state: "completed",
          answer: [
            "Sample response · This developer workspace shows how your assistant will respond.",
            "## What I can help with\n\n- **Agent setup:** Draft instructions and create realistic test questions.\n- **Workspace reports:** Review agent status and reply usage.\n- **Agent changes:** Propose changes for you to confirm.",
            "## Where to start\n\n1. Open **Agent Studio** and add a business knowledge source.\n2. Give your agent a clear role in **Agent Setup**.\n3. Test realistic customer questions in **Playground** before publishing.",
            "**Source:** Local sample workspace. Sales and customer behaviour data require connected services.",
          ].join("\n\n"),
          proposal: null,
        };
        setConversations((items) =>
          items.some((item) => item.id === id)
            ? items
            : [
                {
                  id,
                  title: prompt.slice(0, 80),
                  created_at: pending.created_at,
                },
                ...items,
              ],
        );
      } else {
        const response = await fetch("/api/assistant", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            workspace,
            conversation: id,
            request_id: key,
            message: prompt,
          }),
        });
        result = await response.json();
        if (!response.ok)
          throw new Error(
            (result as unknown as { error: string }).error ??
              "Could not send this message.",
          );
      }
      setTurns((items) =>
        items.map((item) => (item.id === key ? result : item)),
      );
      if (preview)
        previewHistory.current.set(id, [
          ...(previewHistory.current.get(id) ?? []).filter(
            (item) => item.id !== key,
          ),
          result,
        ]);
      retry.current = null;
      if (!preview) {
        try {
          await refresh();
        } catch {
          setError(
            "Your reply is saved. Reload to refresh conversation history.",
          );
        }
      }
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not send this message.",
      );
      setTurns((items) =>
        items.map((item) =>
          item.id === key ? { ...item, state: "failed" } : item,
        ),
      );
    } finally {
      setBusy(false);
      bottom();
    }
  }
  function editHistory(kind: "rename" | "delete", item: Conversation) {
    setHistoryError("");
    setHistoryAction({ kind, item });
  }
  async function updateHistory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!historyAction || busy) return;
    const { kind, item } = historyAction;
    const title = String(
      new FormData(event.currentTarget).get("title") ?? "",
    ).trim();
    if (kind === "rename" && !title) {
      setHistoryError("Enter a conversation name.");
      return;
    }
    setHistoryError("");
    setBusy(true);
    try {
      let updated = { ...item, title };
      if (!preview) {
        const response =
          kind === "delete"
            ? await fetch(
                `/api/assistant?workspace=${workspace}&conversation=${item.id}`,
                { method: "DELETE" },
              )
            : await fetch("/api/assistant", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  workspace,
                  conversation: item.id,
                  title,
                }),
              });
        if (kind === "rename" || !response.ok) {
          const result = await response.json();
          if (!response.ok)
            throw new Error(
              result.error ?? "Could not update the conversation.",
            );
          updated = result;
        }
      }
      if (kind === "delete") {
        setConversations((items) => items.filter(({ id }) => id !== item.id));
        previewHistory.current.delete(item.id);
        if (conversation === item.id) {
          setConversation(null);
          setTurns([]);
          setMessage("");
          setError("");
          retry.current = null;
        }
      } else {
        setConversations((items) =>
          items.map((entry) => (entry.id === item.id ? updated : entry)),
        );
      }
      historyDialog.current?.close();
    } catch (cause) {
      setHistoryError(
        cause instanceof Error
          ? cause.message
          : "Could not update the conversation.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function exportConversation(item: Conversation) {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      const messages = preview
        ? (previewHistory.current.get(item.id) ?? [])
        : (await fetchHistory(item.id)).turns;
      saveText(
        [
          item.title,
          ...messages.map((turn) =>
            turn.answer
              ? `You: ${turn.prompt}\n\nErix: ${formatErixReply(turn.answer)}`
              : `You: ${turn.prompt}`,
          ),
        ].join("\n\n"),
        "erix-conversation.txt",
      );
    } catch {
      setError("Could not download the conversation. Try again.");
    } finally {
      setBusy(false);
    }
  }
  async function confirm(turn: Turn) {
    if (busy || !conversation || preview) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          workspace,
          conversation,
          confirm_turn: turn.id,
        }),
      });
      const result = await response.json();
      if (!response.ok)
        throw new Error(result.error ?? "Could not complete the action.");
      setTurns((items) =>
        items.map((item) => (item.id === turn.id ? result : item)),
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not complete the action.",
      );
    } finally {
      setBusy(false);
    }
  }
  function download(turn: Turn) {
    saveText(
      `Operix AI workspace report\n${name}\n\n${turn.prompt}\n\n${formatErixReply(turn.answer)}`,
      "operix-report.txt",
    );
  }
  const history = (
    <>
      <Brand />
      <Link
        className="ai-back"
        href={
          preview ? "/dev/dashboard" : `/app/dashboard?workspace=${workspace}`
        }
      >
        <ArrowLeft size={15} /> Business overview
      </Link>
      <button
        data-dismiss-drawer
        className="ai-new"
        onClick={start}
        disabled={busy}
      >
        <Plus size={17} /> New conversation
      </button>
      <label className="ai-search">
        Search conversations
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </label>
      <h2>Recent chats</h2>
      <nav aria-label="Conversation history">
        {visible.length ? (
          visible.map((item) => (
            <div className="ai-history-row" key={item.id}>
              <button
                className="ai-history-open"
                data-dismiss-drawer
                aria-current={item.id === conversation ? "page" : undefined}
                onClick={() => open(item.id)}
                disabled={busy}
              >
                <MessageSquare size={15} aria-hidden="true" />
                <span>{item.title}</span>
              </button>
              <details className="ai-history-actions" data-option-menu>
                <summary aria-label={`Options for ${item.title}`}>
                  <MoreHorizontal size={18} aria-hidden="true" />
                </summary>
                <div className="ai-history-menu">
                  <button
                    type="button"
                    disabled={busy}
                    data-menu-action
                    onClick={() => editHistory("rename", item)}
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    data-menu-action
                    onClick={() => exportConversation(item)}
                  >
                    Download chat
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    data-menu-action
                    onClick={() => editHistory("delete", item)}
                  >
                    Delete
                  </button>
                </div>
              </details>
            </div>
          ))
        ) : (
          <p>
            {search
              ? "No matching conversations."
              : "Your conversations will appear here."}
          </p>
        )}
      </nav>
      <div className="ai-workspace-name">
        <span>{name}</span>
        <small>{preview ? "Local developer preview" : "Owner workspace"}</small>
      </div>
    </>
  );
  return (
    <div className={`op-site ai-shell${sidebarOpen ? "" : " ai-collapsed"}`}>
      <dialog
        ref={historyDialog}
        className="ai-edit-dialog"
        data-option-dialog={busy ? undefined : ""}
        aria-labelledby="ai-edit-title"
        onClose={() => setHistoryAction(null)}
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        {historyAction && (
          <form
            key={historyAction.item.id + historyAction.kind}
            onSubmit={updateHistory}
          >
            <h2 id="ai-edit-title">
              {historyAction.kind === "rename" ? "Rename chat" : "Delete chat?"}
            </h2>
            {historyAction.kind === "rename" ? (
              <label>
                Conversation name
                <input
                  name="title"
                  defaultValue={historyAction.item.title}
                  maxLength={80}
                  required
                />
              </label>
            ) : (
              <p>
                Delete “{historyAction.item.title}” and its messages? This can’t
                be undone.
              </p>
            )}
            {historyError && <p role="alert">{historyError}</p>}
            <div className="ai-edit-actions">
              <button
                type="button"
                disabled={busy}
                onClick={() => historyDialog.current?.close()}
              >
                Cancel
              </button>
              <button type="submit" className="primary" disabled={busy}>
                {historyAction.kind === "rename" ? "Save name" : "Delete chat"}
              </button>
            </div>
          </form>
        )}
      </dialog>
      <aside className="ai-sidebar" id="erix-sidebar" hidden={!sidebarOpen}>
        {history}
      </aside>
      <div className="ai-main">
        <header className="ai-header">
          <div>
            <span className="ai-sidebar-toggle">
              <SidebarToggle
                controls="erix-sidebar"
                expanded={sidebarOpen}
                onToggle={() => setSidebarOpen((open) => !open)}
              />
            </span>
            <NavigationDrawer
              iconOnly
              title="Conversation history"
              label="Open conversation history"
              className="ai-history-toggle"
              breakpoint={750}
            >
              <div className="ai-sidebar ai-mobile-history">{history}</div>
            </NavigationDrawer>
            <Sparkles size={18} />
            <h1>Erix</h1>
          </div>
          <span>{preview ? "Sample preview" : "AI Workspace"}</span>
        </header>
        <main id="main" className="ai-content">
          {preview && (
            <p className="ai-preview-note">
              Local developer preview · Responses are scripted. Sign in to use
              Erix and save conversations.
            </p>
          )}
          {!turns.length ? (
            <section className="ai-welcome">
              <div className="ai-welcome-icon">
                <Sparkles size={28} />
              </div>
              <h2>
                What would you like
                <br />
                to work on today?
              </h2>
              <span>
                Build your website agent, ask about Operix, or review your
                workspace.
              </span>
              <div className="ai-prompt-grid">
                {prompts.map(([title, prompt]) => (
                  <button key={title} onClick={() => setMessage(prompt)}>
                    <FileText size={17} />
                    <strong>{title}</strong>
                    <span>{prompt}</span>
                  </button>
                ))}
              </div>
              <Link className="ai-guide op-text-link" href="/docs#first-agent">
                Read the agent setup guide
              </Link>
            </section>
          ) : (
            <section className="ai-messages" aria-label="Conversation messages">
              {turns.map((turn) => (
                <article key={turn.id}>
                  <div className="ai-user-message">
                    <span>You</span>
                    <p>{turn.prompt}</p>
                  </div>
                  <div className="ai-answer">
                    <span className="ai-answer-label">
                      <Sparkles size={16} /> Erix
                    </span>
                    {turn.state === "pending" ? (
                      <p role="status">
                        <LoaderCircle size={15} className="ai-spinner" />{" "}
                        Preparing your reply…
                      </p>
                    ) : turn.state === "failed" ? (
                      <div className="ai-turn-failed">
                        <p>Reply unavailable.</p>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => send(turn.prompt, turn.id)}
                        >
                          Retry message
                        </button>
                      </div>
                    ) : (
                      <>
                        <ErixReply answer={turn.answer} />
                        <button
                          className="ai-download"
                          aria-label="Download response as report"
                          onClick={() => download(turn)}
                        >
                          <Download size={14} /> Save report
                        </button>
                        <button
                          className="ai-download"
                          type="button"
                          onClick={async () => {
                            try {
                              await navigator.clipboard.writeText(
                                formatErixReply(turn.answer),
                              );
                              setCopied(turn.id);
                            } catch {
                              setError(
                                "Copy is unavailable in this browser. Use Save report to download the answer.",
                              );
                            }
                          }}
                        >
                          <Copy size={14} />{" "}
                          <span aria-live="polite">
                            {copied === turn.id ? "Copied" : "Copy reply"}
                          </span>
                        </button>
                        {turn.proposal && (
                          <div className="ai-action">
                            <strong>Review business action</strong>
                            <p>
                              {turn.proposal.kind === "create_agent"
                                ? `Create an active agent named “${turn.proposal.name}”`
                                : `${turn.proposal.kind === "pause_agent" ? "Pause" : "Activate"} agent ${turn.proposal.name || turn.proposal.agent_id}`}
                            </p>
                            {turn.action_completed ? (
                              <>
                                <span>
                                  <Check size={15} /> Action completed
                                </span>
                                {turn.proposal.kind === "create_agent" && (
                                  <Link
                                    className="op-text-link"
                                    href={`/app/agents?workspace=${workspace}&agent=${turn.id}&step=setup`}
                                  >
                                    Configure in Agent Studio
                                  </Link>
                                )}
                              </>
                            ) : (
                              <button
                                disabled={busy}
                                onClick={() => confirm(turn)}
                              >
                                Confirm action
                              </button>
                            )}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </article>
              ))}
              <div ref={end} />
            </section>
          )}
        </main>
        <div className="ai-composer-wrap">
          {error && (
            <p className="ai-error" role="alert">
              {error}
            </p>
          )}
          <form
            className="ai-composer"
            onSubmit={(event) => {
              event.preventDefault();
              void send(message);
            }}
          >
            <label htmlFor="ai-prompt" className="ai-sr-only">
              Message your business assistant
            </label>
            <textarea
              onKeyDown={submitOnEnter}
              id="ai-prompt"
              value={message}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="Ask about your business…"
              maxLength={2000}
              rows={2}
            />
            <div>
              <span>{message.length}/2,000</span>
              <button
                type="submit"
                disabled={busy || !message.trim()}
                aria-label="Send message"
              >
                {busy ? (
                  <LoaderCircle size={18} className="ai-spinner" />
                ) : (
                  <ArrowUp size={18} />
                )}
              </button>
            </div>
          </form>
          <p className="ai-composer-caption">
            AI can make mistakes. Review reports and confirm actions before
            making changes.
          </p>
        </div>
      </div>
    </div>
  );
}
