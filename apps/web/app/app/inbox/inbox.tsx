"use client";

import { submitOnEnter } from "../../submit-on-enter";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  InboxMessage,
  InboxThread,
  Member,
} from "../../../../../packages/contracts/client";
import "./inbox.css";

const channels = [
  "WhatsApp",
  "Instagram",
  "Facebook Messenger",
  "Website chat",
  "Email",
];

export function Inbox({
  workspace,
  name,
  role,
  initial,
  members,
}: {
  workspace: string;
  name: string;
  role: string;
  initial: InboxThread[];
  members: Member[];
}) {
  const [threads, setThreads] = useState(initial);
  const [selected, setSelected] = useState(initial[0]?.id ?? "");
  const [messages, setMessages] = useState<InboxMessage[]>([]);
  const [body, setBody] = useState("");
  const [kind, setKind] = useState<"human" | "note">("human");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [detailOpen, setDetailOpen] = useState(false);
  const [loadedThread, setLoadedThread] = useState("");
  const [reload, setReload] = useState(0);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const visible = threads.filter(
    (item) =>
      (statusFilter === "all" || item.status === statusFilter) &&
      [item.customer_name, item.subject, item.channel].some((value) =>
        value?.toLowerCase().includes(search.trim().toLowerCase()),
      ),
  );
  function selectThread(id: string) {
    if (id !== selected) {
      setBody("");
      setKind("human");
      setError("");
    }
    setSelected(id);
    setDetailOpen(true);
    requestAnimationFrame(() => detailHeading.current?.focus());
  }
  const active = threads.find((item) => item.id === selected);

  const request = useCallback(
    async (method: string, payload?: object, query = "") => {
      const response = await fetch(
        `/api/inbox?workspace=${workspace}${query}`,
        {
          method,
          headers: payload ? { "Content-Type": "application/json" } : undefined,
          body: payload ? JSON.stringify({ workspace, ...payload }) : undefined,
        },
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Inbox is unavailable.");
      return data;
    },
    [workspace],
  );

  useEffect(() => {
    if (!selected) return;
    let mounted = true;
    request("GET", undefined, `&thread=${selected}`)
      .then((items) => {
        if (mounted) {
          setMessages(items);
          setLoadedThread(selected);
        }
      })
      .catch((reason) => {
        if (mounted) setError(reason.message);
      });
    return () => {
      mounted = false;
    };
  }, [selected, request, reload]);

  async function refresh(id = selected) {
    const list = (await request("GET")) as InboxThread[];
    setThreads(list);
    setSelected(id || list[0]?.id || "");
    if (id) {
      setMessages(await request("GET", undefined, `&thread=${id}`));
      setLoadedThread(id);
    }
  }

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const element = event.currentTarget;
    const form = new FormData(element);
    setBusy(true);
    setError("");
    try {
      const created = (await request("POST", {
        operation: "create",
        input: {
          channel: "website",
          customer_name: form.get("customer_name"),
          customer_contact: form.get("customer_contact"),
          subject: form.get("subject"),
          message: form.get("message"),
        },
      })) as InboxThread;
      element.reset();
      setThreads((items) => [
        created,
        ...items.filter((item) => item.id !== created.id),
      ]);
      selectThread(created.id);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not create conversation.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function send(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || busy) return;
    setBusy(true);
    setError("");
    try {
      await request("POST", { thread: selected, kind, body });
      setBody("");
      await refresh();
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not save message.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function update(change: object) {
    if (!selected || busy) return;
    setBusy(true);
    setError("");
    try {
      await request("PATCH", { thread: selected, update: change });
      await refresh();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not update conversation.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="inbox-heading">
        <div>
          <p>Workspace / Inbox</p>
          <h1>Unified Inbox</h1>
          <span>{name}</span>
        </div>
        <span>
          {threads.filter((item) => item.status === "open").length} open
        </span>
      </div>
      <details className="inbox-channel-details">
        <summary>Channel availability</summary>
        <div className="inbox-channels" aria-label="Channel availability">
          {channels.map((channel) => (
            <div key={channel}>
              <strong>{channel}</strong>
              <span>
                {channel === "Website chat"
                  ? "Internal preview"
                  : "Connection required"}
              </span>
            </div>
          ))}
        </div>
      </details>
      {error && (
        <p role="alert" className="inbox-error">
          {error}{" "}
          <button
            type="button"
            className="quiet"
            onClick={() => {
              setError("");
              setReload((value) => value + 1);
            }}
          >
            Reload messages
          </button>
        </p>
      )}
      <div className="inbox-layout" data-detail={detailOpen}>
        <aside className="inbox-list">
          <h2 tabIndex={-1} ref={listHeading}>
            Conversations
          </h2>
          <label>
            Search conversations
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <label>
            Filter by status
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
            >
              <option value="all">All conversations</option>
              <option value="open">Open</option>
              <option value="closed">Closed</option>
            </select>
          </label>
          {threads.length > 0 && !visible.length && (
            <p>No conversations match these filters.</p>
          )}
          {threads.length === 0 && <p>No conversations yet.</p>}
          {visible.map((item) => (
            <button
              key={item.id}
              className={selected === item.id ? "selected" : ""}
              disabled={busy}
              aria-current={selected === item.id ? "true" : undefined}
              onClick={() => selectThread(item.id)}
            >
              <strong>{item.customer_name}</strong>
              <span>{item.subject || "Website chat"}</span>
              <small>
                {item.status} · {item.mode}
              </small>
            </button>
          ))}
          {role !== "support" && (
            <details>
              <summary>New website conversation</summary>
              <form onSubmit={create}>
                <label>
                  Customer name
                  <input name="customer_name" required maxLength={120} />
                </label>
                <label>
                  Contact
                  <input name="customer_contact" maxLength={255} />
                </label>
                <label>
                  Subject
                  <input name="subject" maxLength={200} />
                </label>
                <label>
                  First message
                  <textarea name="message" required maxLength={10000} />
                </label>
                <button disabled={busy}>Create conversation</button>
              </form>
            </details>
          )}
        </aside>
        <section className="inbox-detail">
          {active ? (
            <>
              <button
                type="button"
                className="inbox-back quiet"
                onClick={() => {
                  setDetailOpen(false);
                  requestAnimationFrame(() => listHeading.current?.focus());
                }}
              >
                ← All conversations
              </button>
              <header>
                <div>
                  <h2 tabIndex={-1} ref={detailHeading}>
                    {active.customer_name}
                  </h2>
                  <p>
                    {active.customer_contact || active.channel} ·{" "}
                    {active.subject}
                  </p>
                </div>
                <div className="inbox-controls">
                  <label>
                    Mode
                    <select
                      value={active.mode}
                      disabled={busy}
                      onChange={(event) => update({ mode: event.target.value })}
                    >
                      <option value="human">Human</option>
                      <option value="ai">AI</option>
                    </select>
                  </label>
                  <label>
                    Status
                    <select
                      value={active.status}
                      disabled={busy}
                      onChange={(event) =>
                        update({ status: event.target.value })
                      }
                    >
                      <option value="open">Open</option>
                      <option value="closed">Closed</option>
                    </select>
                  </label>
                  {role === "owner" && (
                    <label>
                      Assign
                      <select
                        value={active.assignee_id ?? ""}
                        disabled={busy}
                        onChange={(event) =>
                          update({ assignee_id: event.target.value || null })
                        }
                      >
                        <option value="">Unassigned</option>
                        {members.map((member) => (
                          <option key={member.user_id} value={member.user_id}>
                            {member.role} · {member.user_id.slice(0, 8)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              </header>
              {active.mode === "ai" && (
                <p className="inbox-notice">
                  AI mode is configured. Automatic customer replies require a
                  connected channel and agent.
                </p>
              )}
              <div className="inbox-history" aria-label="Conversation history">
                {loadedThread !== selected && !error && (
                  <p role="status">Loading messages…</p>
                )}
                {loadedThread === selected &&
                  messages.map((message) => (
                    <article key={message.id} className={message.kind}>
                      <small>
                        {message.kind} ·{" "}
                        {new Date(message.created_at).toLocaleString()}
                      </small>
                      <p>{message.body}</p>
                    </article>
                  ))}
              </div>
              <form className="inbox-composer" onSubmit={send}>
                <div>
                  <button
                    type="button"
                    aria-pressed={kind === "human"}
                    onClick={() => setKind("human")}
                  >
                    Reply
                  </button>
                  <button
                    type="button"
                    aria-pressed={kind === "note"}
                    onClick={() => setKind("note")}
                  >
                    Internal note
                  </button>
                </div>
                <label>
                  <span>{kind === "note" ? "Internal note" : "Reply"}</span>
                  <textarea
                    disabled={busy || loadedThread !== selected}
                    onKeyDown={submitOnEnter}
                    value={body}
                    onChange={(event) => setBody(event.target.value)}
                    maxLength={10000}
                    required
                  />
                </label>
                <button
                  disabled={busy || loadedThread !== selected || !body.trim()}
                >
                  {kind === "note" ? "Save note" : "Save reply"}
                </button>
                {kind === "human" && (
                  <small>
                    Saved replies remain in Operix until this channel is
                    connected.
                  </small>
                )}
              </form>
            </>
          ) : (
            <p>Select a conversation to see its history.</p>
          )}
        </section>
      </div>
    </div>
  );
}
