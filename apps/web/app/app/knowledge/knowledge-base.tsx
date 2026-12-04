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
  const [notice, setNotice] = useState("");
  const scanControl = useRef<AbortController | null>(null);
  const pendingStart = useRef<{
    id: string;
    url: string;
    share: boolean;
  } | null>(null);
  const pauseScan = useRef(false);
  useEffect(() => () => scanControl.current?.abort(), []);
  const file = useRef<HTMLInputElement>(null);
  const sourceTitle = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (adding || editing) sourceTitle.current?.focus();
  }, [adding, editing]);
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
    setNotice("");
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
      setNotice("Source saved and indexed.");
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
    setError("");
    setNotice("");
    if (item.size > 1_000_000) {
      setError("Choose a file that is 1 MB or smaller.");
      event.target.value = "";
      return;
    }
    setBusy(true);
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
      setNotice("File uploaded and indexed.");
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
    setNotice("");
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
      <header className="kb-intro">
        <h2>Business knowledge</h2>
        <p>Add the information your agent needs to answer customers.</p>
      </header>
      <section className="kb-crawl" aria-labelledby="crawl-heading">
        <div>
          <h3 id="crawl-heading">Scan your website</h3>
          <p>
            Enter a public HTTPS website. Operix follows its sitemap and
            readable links on the same host.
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
        {error && !adding && !editing && (
          <p className="kb-error" role="alert">
            {error}
          </p>
        )}
        {notice && (
          <p className="kb-notice" role="status">
            {notice}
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
          <details className="kb-crawl-history">
            <summary>Recent scans ({crawls.length})</summary>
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
                              setAdding(false);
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
          </details>
        )}
        <div className="kb-alternatives">
          <div>
            <button
              type="button"
              className="kb-secondary"
              onClick={() => file.current?.click()}
              disabled={busy || adding || editing}
            >
              <FileUp size={16} aria-hidden /> Upload file
            </button>
            <small>PDF, Word, CSV, Excel, text or Markdown · up to 1 MB</small>
            <input
              ref={file}
              type="file"
              accept=".pdf,.docx,.csv,.xlsx,.txt,.md"
              onChange={upload}
              hidden
            />
          </div>
          <div>
            <button
              type="button"
              className="kb-secondary"
              disabled={busy || adding || editing}
              onClick={() => {
                setError("");
                setNotice("");
                setForm(blank());
                setAdding(true);
              }}
            >
              <Plus size={16} aria-hidden /> Add manually
            </button>
            <small>FAQs, products, services or business policies</small>
          </div>
        </div>
      </section>
      {sources.length === 0 && !adding && (
        <p className="kb-empty">
          Saved sources will appear here after you add them.
        </p>
      )}
      {(sources.length > 0 || adding) && (
        <div className="kb-layout">
          {sources.length > 0 && (
            <aside className="kb-sources">
              <div className="kb-source-title">
                <strong>Saved sources</strong>
                <span>{sources.length}</span>
              </div>
              {(showAllSources ? sources : sources.slice(0, 15)).map(
                (source) => (
                  <button
                    key={source.id}
                    className={
                      !adding && selected?.id === source.id
                        ? "kb-source selected"
                        : "kb-source"
                    }
                    onClick={() => {
                      setSelected(source);
                      setEditing(false);
                      setAdding(false);
                    }}
                  >
                    <BookOpen size={16} />
                    <span>
                      <strong>{source.title}</strong>
                      <small>
                        {source.agent_visible
                          ? "Shared with website agents"
                          : "Private to workspace"}
                      </small>
                    </span>
                  </button>
                ),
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
          )}
          <section className="kb-work">
            <div className="kb-choice">
              <h3>
                {editing
                  ? "Update source"
                  : adding
                    ? "Add a source"
                    : selected
                      ? selected.title
                      : "Business information"}
              </h3>
              {selected && !editing && !adding && (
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
            {!editing && !adding && selected ? (
              <SourceOverview
                source={selected}
                onEdit={() => void edit(selected)}
                onToggle={() => void toggleVisibility(selected)}
                canShare={role === "owner"}
                busy={busy}
              />
            ) : adding || editing ? (
              <form className="kb-form" onSubmit={save}>
                {!editing && (
                  <div className="kb-kind-grid">
                    {kinds.map(([kind, label, Icon, description]) => (
                      <button
                        type="button"
                        key={kind}
                        className={form.kind === kind ? "chosen" : ""}
                        aria-pressed={form.kind === kind}
                        onClick={() =>
                          setForm((current) => ({ ...current, kind }))
                        }
                      >
                        <Icon size={17} />
                        <strong>{label}</strong>
                        <small>{description}</small>
                      </button>
                    ))}
                  </div>
                )}
                <label>
                  Title
                  <input
                    ref={sourceTitle}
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
                        setForm({
                          ...form,
                          agent_visible: event.target.checked,
                        })
                      }
                    />
                    Allow published website agents to use this source when
                    answering visitors.
                  </label>
                )}
                {error && (
                  <p className="kb-error" role="alert">
                    {error}
                  </p>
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
                      ? "Save changes"
                      : form.kind === "website"
                        ? "Import and index"
                        : "Save source"}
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
      )}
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
      <p>
        {source.agent_visible
          ? "Published website agents can use this source."
          : "Only workspace editors can access this source."}
      </p>
      {source.source_url && (
        <a href={source.source_url} target="_blank" rel="noreferrer">
          View imported page
        </a>
      )}
      <div className="kb-form-actions">
        <button
          type="button"
          className="kb-secondary"
          onClick={onEdit}
          disabled={busy}
        >
          Edit source
        </button>
        {canShare && (
          <button
            type="button"
            className="kb-secondary"
            onClick={onToggle}
            disabled={busy}
          >
            {source.agent_visible
              ? "Make private"
              : "Share with website agents"}
          </button>
        )}
      </div>
    </div>
  );
}
