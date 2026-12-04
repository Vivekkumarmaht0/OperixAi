"use client";

import { useEffect, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  FileUp,
  LoaderCircle,
  MessageCircleQuestion,
  Package,
  Plus,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import type {
  CrawlRun,
  KnowledgeSource,
  SourceInput,
} from "../../../../../packages/contracts/client";
import "./knowledge.css";

const kinds = [
  ["faq", "FAQ", MessageCircleQuestion, "Answer common customer questions."],
  [
    "product",
    "Product or service",
    Package,
    "Add verified items, services, and details.",
  ],
  [
    "policy",
    "Business policy",
    ShieldCheck,
    "Add returns, delivery, or operating policies.",
  ],
] as const;
const blank = (kind: SourceInput["kind"] = "faq"): SourceInput => ({
  kind,
  title: "",
  content: "",
  source_url: kind === "website" ? "https://" : undefined,
  agent_visible: false,
});
const uid = () => crypto.randomUUID();

export function KnowledgeBase({
  workspace,
  role,
  initial,
  initialCrawls,
  website,
}: {
  workspace: string;
  role: string;
  initial: KnowledgeSource[];
  initialCrawls: CrawlRun[];
  website: string;
}) {
  const [sources, setSources] = useState(initial),
    [selected, setSelected] = useState<KnowledgeSource | null>(
      initial[0] ?? null,
    );
  const [form, setForm] = useState(blank()),
    [editing, setEditing] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [crawls, setCrawls] = useState(initialCrawls);
  const [scanUrl, setScanUrl] = useState(website);
  const [shareSources, setShareSources] = useState(false);
  const [showAllSources, setShowAllSources] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [adding, setAdding] = useState(false);
  const [scanProgress, setScanProgress] = useState<CrawlRun | null>(null);
  const scanControl = useRef<AbortController | null>(null);
  const pendingStart = useRef<{
    id: string;
    url: string;
    share: boolean;
  } | null>(null);
  const pauseScan = useRef(false);
  useEffect(() => () => scanControl.current?.abort(), []);
  const file = useRef<HTMLInputElement>(null);
  async function request(
    method: string,
    body?: object,
    query = "",
    signal?: AbortSignal,
  ) {
    const response = await fetch(`/api/knowledge${query}`, {
      method,
      signal,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = response.status === 204 ? null : await response.json();
    if (!response.ok)
      throw new Error(data.error ?? "Knowledge Base is unavailable.");
    return data;
  }
  async function refresh(next?: string) {
    const list = (await request(
      "GET",
      undefined,
      `?workspace=${workspace}`,
    )) as KnowledgeSource[];
    setSources(list);
    setSelected(list.find((item) => item.id === next) ?? list[0] ?? null);
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const data =
        editing && selected
          ? await request("PATCH", {
              workspace,
              sourceId: selected.id,
              source: form,
            })
          : form.kind === "website"
            ? await request("POST", {
                operation: "import",
                workspace,
                key: uid(),
                url: form.source_url,
                title: form.title,
                agent_visible: form.agent_visible,
              })
            : await request("POST", {
                operation: "create",
                workspace,
                key: uid(),
                source: form,
              });
      await refresh(data.id);
      setEditing(false);
      setAdding(false);
      setForm(blank());
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not save this source.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function upload(event: React.ChangeEvent<HTMLInputElement>) {
    const item = event.target.files?.[0];
    if (!item) return;
    if (item.size > 1_000_000) {
      setError("Files must be 1 MB or smaller for this preview.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () =>
          resolve(String(reader.result).split(",")[1] ?? "");
        reader.onerror = () => reject(new Error("The file could not be read."));
        reader.readAsDataURL(item);
      });
      const data = await request("POST", {
        operation: "upload",
        workspace,
        key: uid(),
        title: item.name.replace(/\.[^.]+$/, ""),
        filename: item.name,
        content_base64: base64,
      });
      await refresh(data.id);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not upload this file.",
      );
    } finally {
      setBusy(false);
      if (file.current) file.current.value = "";
    }
  }
  async function scan(resume?: CrawlRun) {
    if (busy || scanControl.current) return;
    const url = resume?.root_url ?? scanUrl;
    const share = resume?.share_sources ?? shareSources;
    if (
      !resume &&
      (pendingStart.current?.url !== url ||
        pendingStart.current.share !== share)
    )
      pendingStart.current = { id: uid(), url, share };
    const key = resume?.id ?? pendingStart.current?.id;
    if (!key) return;
    const controller = new AbortController();
    scanControl.current = controller;
    pauseScan.current = false;
    setBusy(true);
    setScanning(true);
    setError("");
    let batch = resume?.batch ?? 0;
    try {
      while (!pauseScan.current) {
        const run: CrawlRun = await request(
          "POST",
          {
            operation: "crawl",
            workspace,
            key,
            url,
            batch,
            share_sources: share,
          },
          "",
          controller.signal,
        );
        pendingStart.current = null;
        setScanProgress(run);
        setCrawls((items) =>
          [run, ...items.filter((item) => item.id !== run.id)].slice(0, 20),
        );
        if (run.status !== "processing") {
          if (run.status === "failed")
            setError(
              "No readable pages were found. Check the URL or upload a file.",
            );
          break;
        }
        batch = run.batch;
      }
      await refresh();
    } catch (reason) {
      if (!controller.signal.aborted) {
        setError(
          reason instanceof Error ? reason.message : "Website scan failed.",
        );
      }
    } finally {
      scanControl.current = null;
      if (!controller.signal.aborted) {
        setBusy(false);
        setScanning(false);
      }
    }
  }
  async function remove() {
    if (!selected || !confirm(`Delete ${selected.title}?`)) return;
    setBusy(true);
    try {
      await request(
        "DELETE",
        undefined,
        `?workspace=${workspace}&source=${selected.id}`,
      );
      await refresh();
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not delete this source.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function edit(source: KnowledgeSource) {
    setBusy(true);
    try {
      const detail = await request(
        "GET",
        undefined,
        `?workspace=${workspace}&source=${source.id}`,
      );
      setSelected(source);
      setForm({
        kind: source.kind,
        title: source.title,
        content: detail.content,
        source_url: source.source_url,
        agent_visible: source.agent_visible,
      });
      setEditing(true);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not load this source.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function toggleVisibility(source: KnowledgeSource) {
    setBusy(true);
    setError("");
    try {
      await request("PATCH", {
        operation: "visibility",
        workspace,
        sourceId: source.id,
        agent_visible: !source.agent_visible,
      });
      await refresh(source.id);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not change source visibility.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="kb-embedded">
      <section className="kb-hero">
        <div>
          <h2>Add business knowledge</h2>
          <p>
            Scan your website, upload a file up to 1 MB, or add information by
            hand.
          </p>
        </div>
        <div className="kb-hero-actions">
          <button
            className="kb-secondary"
            onClick={() => file.current?.click()}
            disabled={busy}
          >
            <FileUp size={16} /> Upload file
          </button>
          <input
            ref={file}
            type="file"
            accept=".pdf,.docx,.csv,.xlsx,.txt,.md"
            onChange={upload}
            hidden
          />
          <button
            className="kb-primary"
            onClick={() => {
              setEditing(false);
              setForm(blank());
              setSelected(null);
              setAdding(true);
            }}
            disabled={busy}
          >
            <Plus size={16} /> Add knowledge
          </button>
        </div>
      </section>
      <section className="kb-crawl" aria-labelledby="crawl-heading">
        <div>
          <h2 id="crawl-heading">Scan your website</h2>
          <p>
            Operix follows the sitemap and links to readable pages on the same
            public HTTPS host. Large sites scan in batches. You can pause and
            resume later.
          </p>
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void scan();
          }}
        >
          <label>
            Website URL
            <input
              type="url"
              required
              placeholder="https://example.com"
              value={scanUrl}
              onChange={(event) => setScanUrl(event.target.value)}
            />
          </label>
          <button className="kb-primary" disabled={busy}>
            {scanning ? "Scanning…" : "Scan website"}
          </button>
          {role === "owner" && (
            <label className="kb-scan-share">
              <input
                type="checkbox"
                checked={shareSources}
                disabled={busy}
                onChange={(event) => setShareSources(event.target.checked)}
              />
              Allow website agents to use all pages indexed by this scan
            </label>
          )}
        </form>
        {scanProgress && (
          <p role="status">
            {scanProgress.pages_checked} pages checked ·{" "}
            {scanProgress.pages_indexed} indexed ·{" "}
            {scanning
              ? "Scanning"
              : scanProgress.status === "processing"
                ? "Ready to resume"
                : scanProgress.status}
          </p>
        )}
        {scanning && (
          <button
            type="button"
            className="kb-secondary"
            onClick={() => {
              pauseScan.current = true;
            }}
          >
            Pause after this batch
          </button>
        )}
        {!busy &&
          crawls
            .filter((run) => run.can_resume)
            .map((run) => (
              <button
                type="button"
                key={run.id}
                className="kb-secondary"
                onClick={() => void scan(run)}
              >
                Resume scan · {new URL(run.root_url).hostname}
              </button>
            ))}
        {crawls.length > 0 && (
          <div className="kb-crawl-history">
            <h3>Recent scans</h3>
            {crawls.map((run) => (
              <details key={run.id}>
                <summary>
                  {run.root_url} · {run.status} · {run.pages_indexed} indexed ·{" "}
                  {new Date(run.started_at).toLocaleString()}
                </summary>
                {run.error_code && <p role="status">{run.error_code}</p>}
                <ul>
                  {run.pages.map((page) => (
                    <li key={page.url}>
                      <span>{page.title || page.url}</span> · {page.status}
                      {page.error_code ? ` (${page.error_code})` : ""}
                      {page.source_id && (
                        <button
                          type="button"
                          onClick={() => {
                            const source = sources.find(
                              (item) => item.id === page.source_id,
                            );
                            if (source) {
                              setSelected(source);
                              setEditing(false);
                            }
                          }}
                        >
                          Review source
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        )}
      </section>
      {error && (
        <p className="kb-error" role="alert">
          {error}
        </p>
      )}
      <div className="kb-layout">
        <aside className="kb-sources">
          <div className="kb-source-title">
            <strong>Sources</strong>
            <span>{sources.length}</span>
          </div>
          {sources.length ? (
            (showAllSources ? sources : sources.slice(0, 15)).map((source) => (
              <button
                key={source.id}
                className={
                  selected?.id === source.id
                    ? "kb-source selected"
                    : "kb-source"
                }
                onClick={() => {
                  setSelected(source);
                  setEditing(false);
                }}
              >
                <BookOpen size={16} />
                <span>
                  <strong>{source.title}</strong>
                  <small>
                    {source.kind} · {source.chunks}{" "}
                    {source.chunks === 1 ? "chunk" : "chunks"}
                  </small>
                </span>
              </button>
            ))
          ) : (
            <p className="kb-empty">Add your first approved source.</p>
          )}
          {sources.length > 15 && (
            <button
              className="kb-secondary"
              type="button"
              onClick={() => setShowAllSources(!showAllSources)}
            >
              {showAllSources
                ? "Show fewer sources"
                : `Show all ${sources.length} sources`}
            </button>
          )}
        </aside>
        <section className="kb-work">
          <div className="kb-choice">
            <strong>
              {editing
                ? "Update source"
                : selected
                  ? selected.title
                  : "Business information"}
            </strong>
            {selected && !editing && (
              <button
                className="kb-delete"
                type="button"
                onClick={remove}
                disabled={busy}
              >
                <Trash2 size={16} aria-hidden="true" /> Delete source
              </button>
            )}
          </div>
          {!editing && selected ? (
            <SourceOverview
              source={selected}
              onEdit={() => void edit(selected)}
              onToggle={() => void toggleVisibility(selected)}
              canShare={role === "owner"}
              busy={busy}
            />
          ) : adding || editing ? (
            <form className="kb-form" onSubmit={save}>
              <div className="kb-kind-grid">
                {kinds.map(([kind, label, Icon, description]) => (
                  <button
                    type="button"
                    key={kind}
                    className={form.kind === kind ? "chosen" : ""}
                    onClick={() => setForm(blank(kind))}
                  >
                    <Icon size={17} />
                    <strong>{label}</strong>
                    <small>{description}</small>
                  </button>
                ))}
              </div>
              <label>
                Title
                <input
                  required
                  maxLength={160}
                  value={form.title}
                  onChange={(event) =>
                    setForm({ ...form, title: event.target.value })
                  }
                  placeholder={
                    form.kind === "faq"
                      ? "Shipping questions"
                      : "Name this source"
                  }
                />
              </label>
              {form.kind === "website" ? (
                <label>
                  Public HTTPS address
                  <input
                    required
                    type="url"
                    value={form.source_url ?? ""}
                    onChange={(event) =>
                      setForm({ ...form, source_url: event.target.value })
                    }
                  />
                  <small className="kb-import-note">
                    Imports readable text from this page only after
                    public-network checks.
                  </small>
                </label>
              ) : (
                <label>
                  {form.kind === "faq"
                    ? "Questions and answers"
                    : "Verified content"}
                  <textarea
                    required
                    rows={10}
                    maxLength={1_000_000}
                    value={form.content}
                    onChange={(event) =>
                      setForm({ ...form, content: event.target.value })
                    }
                    placeholder={
                      form.kind === "faq"
                        ? "Q: What are your opening hours?\nA: We are open Monday–Saturday, 10am–7pm."
                        : "Add only facts agents may share with customers."
                    }
                  />
                </label>
              )}
              {role === "owner" && (
                <label className="kb-share-toggle">
                  <input
                    type="checkbox"
                    checked={form.agent_visible ?? false}
                    onChange={(event) =>
                      setForm({ ...form, agent_visible: event.target.checked })
                    }
                  />
                  Allow published website agents to use this source when
                  answering visitors.
                </label>
              )}
              <div className="kb-form-actions">
                <button
                  type="button"
                  className="kb-secondary"
                  onClick={() => {
                    setEditing(false);
                    setAdding(false);
                    setForm(blank());
                  }}
                >
                  Cancel
                </button>
                <button className="kb-primary" disabled={busy}>
                  {busy ? (
                    <LoaderCircle className="kb-spin" size={16} />
                  ) : (
                    <Check size={16} />
                  )}{" "}
                  {editing
                    ? "Update and reindex"
                    : form.kind === "website"
                      ? "Import and index"
                      : "Index source"}
                </button>
              </div>
            </form>
          ) : (
            <p>
              Scan your website, upload a file, or add a business fact to get
              started.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
function SourceOverview({
  source,
  onEdit,
  onToggle,
  canShare,
  busy,
}: {
  source: KnowledgeSource;
  onEdit: () => void;
  onToggle: () => void;
  canShare: boolean;
  busy: boolean;
}) {
  return (
    <div className="kb-overview">
      <div className="kb-source-icon">
        <BookOpen size={26} />
      </div>
      <p className="kb-eyebrow">{source.kind} source</p>
      <h2>{source.title}</h2>
      <p>
        Revision {source.revision} · {source.chunks} indexed{" "}
        {source.chunks === 1 ? "chunk" : "chunks"} ·{" "}
        {Math.max(1, Math.ceil(source.byte_size / 1024))} KB
      </p>
      {source.source_url && (
        <a href={source.source_url} target="_blank" rel="noreferrer">
          View imported page
        </a>
      )}
      <button className="kb-primary" onClick={onEdit}>
        Update source
      </button>
      <p>
        {source.agent_visible
          ? "Available to published website agents"
          : "Private to workspace editors"}
      </p>
      {canShare && (
        <button
          type="button"
          className="kb-secondary"
          onClick={onToggle}
          disabled={busy}
        >
          {source.agent_visible
            ? "Remove from website agent"
            : "Share with website agent"}
        </button>
      )}
      <small>
        Updates replace this source’s index atomically. Customer agents use only
        approved sources.
      </small>
    </div>
  );
}
