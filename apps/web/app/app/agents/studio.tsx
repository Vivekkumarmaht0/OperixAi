"use client";
import { submitOnEnter } from "../../submit-on-enter";
import Link from "next/link";
import {
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Bot,
  BookOpen,
  Check,
  ChevronRight,
  FlaskConical,
  GitBranch,
  LoaderCircle,
  Pause,
  Play,
  Plus,
  Save,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import type {
  Agent,
  AgentConfig as ConfigPayload,
  AgentStudio,
  QuotaUsage,
  StudioOptions,
  TestRun,
} from "../../../../../packages/contracts/client";
import { Brand } from "../../brand";
import { defaultConfig, sampleStudio } from "./sample";
import "./studio.css";

const tabs = [
  ["knowledge", "Business knowledge", BookOpen],
  ["configuration", "Agent setup", Settings2],
  ["playground", "Playground", FlaskConical],
  ["history", "History", GitBranch],
] as const;
type Tab = (typeof tabs)[number][0];
type AgentConfig = Required<ConfigPayload>;
const toolCopy = {
  business_profile: [
    "Public business profile",
    "Read the business name. Private owner data stays outside this tool.",
  ],
  human_handoff: [
    "Request human support",
    "Simulate escalation when a customer needs a person.",
  ],
} as const;
function Panel({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="studio-panel">
      <h2>{title}</h2>
      {description && <p className="studio-help">{description}</p>}
      {children}
    </section>
  );
}

export function Studio({
  workspace,
  name,
  agents: initialAgents,
  quota,
  options,
  initial,
  preview = false,
  canDelete = preview,
  canUseAssistant = preview,
  knowledge,
  initialStep,
}: {
  workspace: string;
  name: string;
  agents: Agent[];
  quota: QuotaUsage;
  options: StudioOptions;
  initial: AgentStudio | null;
  preview?: boolean;
  canDelete?: boolean;
  canUseAssistant?: boolean;
  knowledge?: ReactNode;
  initialStep?: "knowledge" | "configuration" | "playground";
}) {
  const [agents, setAgents] = useState(initialAgents);
  const [detail, setDetail] = useState(initial);
  const [config, setConfig] = useState<AgentConfig>({
    ...defaultConfig(initial?.config.name ?? ""),
    ...initial?.config,
  });
  const [tab, setTab] = useState<Tab>(
    initialStep ?? (knowledge ? "knowledge" : "configuration"),
  );
  const availableTabs = knowledge
    ? tabs
    : tabs.filter(([value]) => value !== "knowledge");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const createRequest = useRef<{ name: string; key: string } | null>(null);
  const [showMoreTests, setShowMoreTests] = useState(false);
  const [prompt, setPrompt] = useState("");
  const [test, setTest] = useState<TestRun | null>(null);
  const [publishConfirm, setPublishConfirm] = useState(false);
  const [previewAgents, setPreviewAgents] = useState<
    Record<string, AgentStudio>
  >(initial ? { [initial.id]: initial } : {});
  const dirty =
    detail !== null && JSON.stringify(config) !== JSON.stringify(detail.config);
  const current = detail?.versions.find(
    (version) => version.id === detail.published_version,
  );
  const hasChanges =
    current &&
    JSON.stringify(detail?.config) !== JSON.stringify(current.config);
  const activeCount = agents.filter((agent) => agent.active).length;
  const atLimit = activeCount >= quota.agent_limit;

  function loaded(next: AgentStudio) {
    if (detail?.id !== next.id) setShowMoreTests(false);
    setDetail(next);
    setConfig({ ...defaultConfig(next.config.name), ...next.config });
    setAgents((items) => {
      const item = { id: next.id, name: next.config.name, active: next.active };
      return items.some((agent) => agent.id === next.id)
        ? items.map((agent) => (agent.id === next.id ? item : agent))
        : [...items, item];
    });
  }
  async function request(body: object) {
    const response = await fetch("/api/agent-studio", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ workspace, ...body }),
    });
    const result = await response.json();
    if (!response.ok)
      throw new Error(result.error ?? "The request could not be completed.");
    return result;
  }
  async function select(id: string, discard = false) {
    if (dirty && !discard) {
      setError("Save or discard your changes before switching agents.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    setTest(null);
    setPublishConfirm(false);
    try {
      if (preview) loaded(previewAgents[id]);
      else {
        const response = await fetch(
          `/api/agent-studio?workspace=${workspace}&agent=${id}`,
          { cache: "no-store" },
        );
        const result = await response.json();
        if (!response.ok)
          throw new Error(result.error ?? "Could not load this agent.");
        loaded(result);
      }
      if (tab === "knowledge" && !discard) setTab("configuration");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not load this agent.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function create(event: FormEvent) {
    event.preventDefault();
    if (!newName.trim() || busy) return;
    if (dirty) {
      setError("Save or discard the current draft first.");
      return;
    }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (createRequest.current?.name !== newName.trim()) {
        createRequest.current = {
          name: newName.trim(),
          key: crypto.randomUUID(),
        };
      }
      const next = preview
        ? sampleStudio(newName.trim(), crypto.randomUUID())
        : await request({
            operation: "create",
            name: newName.trim(),
            key: createRequest.current.key,
          });
      loaded(next);
      if (preview) setPreviewAgents((items) => ({ ...items, [next.id]: next }));
      setAdding(false);
      setNewName("");
      createRequest.current = null;
      setTab("configuration");
      setTest(null);
      setNotice(
        preview
          ? "Sample agent created."
          : "Agent created. Configure and test it before publishing.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not create agent.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function removeAgent() {
    if (
      !detail ||
      busy ||
      !confirm(
        `Delete "${detail.config.name}"? Its website widget will stop responding. Previous activity will be retained.`,
      )
    )
      return;
    const id = detail.id;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      if (preview) {
        setPreviewAgents((items) => {
          const next = { ...items };
          delete next[id];
          return next;
        });
      } else {
        await request({ operation: "delete", agent: id });
      }
      setAgents((items) => items.filter((agent) => agent.id !== id));
      setDetail(null);
      setTest(null);
      setPrompt("");
      setShowMoreTests(false);
      setNotice("Agent deleted.");
    } catch (error) {
      setError(
        error instanceof Error ? error.message : "Could not delete the agent.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function mutate(operation: "save" | "publish" | "state") {
    if (!detail || busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      let next: AgentStudio;
      if (preview) {
        next = structuredClone(detail);
        if (operation === "save") {
          next.config = structuredClone(config);
          next.draft_revision++;
        }
        if (operation === "state") next.active = !next.active;
        if (operation === "publish") {
          const version = {
            id: crypto.randomUUID(),
            version_number: (next.versions[0]?.version_number ?? 0) + 1,
            config: structuredClone(next.config),
            published_at: new Date().toISOString(),
          };
          next.versions.unshift(version);
          next.published_version = version.id;
          next.active = true;
          next.draft_revision++;
        }
        setPreviewAgents((items) => ({ ...items, [next.id]: next }));
      } else
        next = await request({
          operation,
          agent: detail.id,
          config,
          revision: detail.draft_revision,
          active: !detail.active,
          key: crypto.randomUUID(),
        });
      loaded(next);
      if (operation === "save") setTab("playground");
      setPublishConfirm(false);
      setTest(null);
      setNotice(
        operation === "save"
          ? "Draft saved."
          : operation === "publish"
            ? "Version published to the workspace registry. Customer channels require a connected integration."
            : next.active
              ? "Agent activated."
              : "Agent paused.",
      );
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "The change could not be saved.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function runTest(event: FormEvent) {
    event.preventDefault();
    if (!detail || !prompt.trim() || busy || dirty) return;
    const submittedPrompt = prompt;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const run: TestRun = preview
        ? {
            id: crypto.randomUUID(),
            draft_revision: detail.draft_revision,
            prompt: prompt.trim(),
            state: "completed",
            answer: `Sample response · ${config.greeting}\n\nThis local preview shows the playground layout. Sign in to test your saved agent with Gemini.`,
            handoff_requested: false,
            tool_trace: [],
            latency_ms: 0,
            input_tokens: 0,
            output_tokens: 0,
            created_at: new Date().toISOString(),
          }
        : await request({
            operation: "test",
            agent: detail.id,
            revision: detail.draft_revision,
            message: prompt.trim(),
            key: crypto.randomUUID(),
          });
      setTest(run);
      if (run.state === "completed") {
        setPrompt((current) => (current === submittedPrompt ? "" : current));
      }
      if (!preview) {
        const response = await fetch(
          `/api/agent-studio?workspace=${workspace}&agent=${detail.id}`,
          { cache: "no-store" },
        );
        if (response.ok) loaded(await response.json());
      } else {
        const next = {
          ...detail,
          runs: [run, ...detail.runs].slice(0, 10),
          performance: {
            ...detail.performance,
            completed: detail.performance.completed + 1,
          },
        };
        loaded(next);
        setPreviewAgents((items) => ({ ...items, [next.id]: next }));
      }
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not test your agent.",
      );
    } finally {
      setBusy(false);
    }
  }
  function update<K extends keyof AgentConfig>(key: K, value: AgentConfig[K]) {
    setConfig((valueBefore) => ({ ...valueBefore, [key]: value }));
    setNotice("");
    setPublishConfirm(false);
  }
  function navigateTabs(event: KeyboardEvent<HTMLDivElement>) {
    const index = availableTabs.findIndex(([value]) => value === tab);
    let next = index;
    if (event.key === "ArrowRight") next = (index + 1) % availableTabs.length;
    else if (event.key === "ArrowLeft")
      next = (index + availableTabs.length - 1) % availableTabs.length;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = availableTabs.length - 1;
    else return;
    event.preventDefault();
    setTab(availableTabs[next][0]);
    document.getElementById(`studio-tab-${availableTabs[next][0]}`)?.focus();
  }
  return (
    <div className="op-site studio-shell">
      <aside className="studio-sidebar">
        <Brand />
        <Link
          className="studio-back"
          href={
            preview ? "/dev/dashboard" : `/app/dashboard?workspace=${workspace}`
          }
        >
          <ArrowLeft size={15} /> Business overview
        </Link>
        <div className="studio-list-heading">
          <h2>Your agents</h2>
          <span>{agents.length}</span>
        </div>
        <nav aria-label="Your agents">
          {agents.map((agent) => (
            <button
              key={agent.id}
              disabled={busy}
              aria-current={detail?.id === agent.id ? "page" : undefined}
              onClick={() => select(agent.id)}
            >
              <span className="studio-bot">
                <Bot size={18} />
              </span>
              <span>
                <strong>{agent.name}</strong>
                <small>{agent.active ? "Active slot" : "Paused"}</small>
              </span>
              <ChevronRight size={14} />
            </button>
          ))}
        </nav>
        <button
          className="studio-add"
          disabled={busy || atLimit}
          onClick={() => setAdding(!adding)}
        >
          <Plus size={16} /> New agent
        </button>
        <div className="studio-allowance">
          <span>
            {activeCount} of {quota.agent_limit} agent slots in use
          </span>
          <progress max={Math.max(1, quota.agent_limit)} value={activeCount} />
          <small>{name}</small>
        </div>
      </aside>
      <div className="studio-body">
        <header className="studio-topbar">
          <span>
            Workspace <ChevronRight size={13} /> Agent Studio
          </span>
          {canUseAssistant && (
            <Link
              href={
                preview
                  ? "/dev/ai-workspace"
                  : `/app/ai-workspace?workspace=${workspace}`
              }
            >
              <Sparkles size={15} /> Ask Erix
            </Link>
          )}
        </header>
        <main id="main" className="studio-main">
          {preview && (
            <p className="studio-preview" role="status">
              Local developer preview · Agent changes and playground replies are
              simulated.
            </p>
          )}
          <div className="studio-heading">
            <div>
              <h1>Agent Studio</h1>
              <span>
                Add what your agent should know, then set it up and test it.
              </span>
            </div>
            {detail && tab !== "knowledge" && (
              <div className="studio-heading-actions">
                <button
                  className="studio-secondary"
                  disabled={busy || dirty || (!detail.active && atLimit)}
                  onClick={() => mutate("state")}
                >
                  {detail.active ? <Pause size={15} /> : <Play size={15} />}
                  {detail.active ? "Pause" : "Activate"}
                </button>
                <button
                  className="studio-primary"
                  disabled={busy || dirty || (!detail.active && atLimit)}
                  onClick={() => setPublishConfirm(true)}
                >
                  <ArrowUpRight size={16} /> Publish version
                </button>
                {canDelete && (
                  <button
                    type="button"
                    className="studio-secondary"
                    disabled={busy}
                    onClick={removeAgent}
                  >
                    Delete agent
                  </button>
                )}
                {!preview && detail.published_version && (
                  <Link
                    className="studio-secondary"
                    href={`/app/agents/${detail.id}/widget?workspace=${workspace}`}
                  >
                    Install website widget
                  </Link>
                )}
              </div>
            )}
          </div>
          {adding && (
            <form className="studio-create" onSubmit={create}>
              <label>
                Agent name
                <input
                  required
                  maxLength={80}
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                  placeholder="e.g. Customer support"
                />
              </label>
              <button className="studio-primary" disabled={busy}>
                Create agent
              </button>
              <button
                type="button"
                className="studio-icon-button"
                aria-label="Close new agent form"
                onClick={() => setAdding(false)}
              >
                <X size={17} />
              </button>
            </form>
          )}
          {error && (
            <div className="studio-error" role="alert">
              {error}
              {detail && (
                <button onClick={() => select(detail.id, true)}>
                  Reload saved draft
                </button>
              )}
            </div>
          )}
          {notice && (
            <p className="studio-notice" role="status">
              <Check size={15} /> {notice}
            </p>
          )}
          {publishConfirm && detail && (
            <section className="studio-publish-confirm">
              <div>
                <h2>Publish {config.name}?</h2>
                <p>
                  This creates an immutable version and makes it current for
                  this agent. Customer channels require a connected integration.
                </p>
              </div>
              <button
                className="studio-primary"
                disabled={busy}
                onClick={() => mutate("publish")}
              >
                Confirm publish
              </button>
              <button
                className="studio-secondary"
                onClick={() => setPublishConfirm(false)}
              >
                Cancel
              </button>
            </section>
          )}
          <div
            className="studio-tabs"
            onKeyDown={navigateTabs}
            role="tablist"
            aria-label="Agent editor"
          >
            {availableTabs.map(([value, label, Icon]) => (
              <button
                role="tab"
                id={`studio-tab-${value}`}
                aria-controls={`studio-panel-${value}`}
                aria-selected={tab === value}
                tabIndex={tab === value ? 0 : -1}
                key={value}
                onClick={() => setTab(value)}
              >
                <Icon size={16} />
                {label}
              </button>
            ))}
          </div>
          {knowledge && (
            <section
              hidden={tab !== "knowledge"}
              role="tabpanel"
              id="studio-panel-knowledge"
              aria-labelledby="studio-tab-knowledge"
            >
              {knowledge}
              <div className="studio-knowledge-next">
                <button
                  type="button"
                  className="studio-primary"
                  onClick={() => {
                    setTab("configuration");
                    document
                      .getElementById("studio-tab-configuration")
                      ?.focus();
                  }}
                >
                  Continue to agent setup <ChevronRight size={16} aria-hidden />
                </button>
              </div>
            </section>
          )}
          {tab !== "knowledge" &&
            (!detail ? (
              <section
                className="studio-empty"
                role="tabpanel"
                id={`studio-panel-${tab}`}
                aria-labelledby={`studio-tab-${tab}`}
              >
                <Bot size={36} />
                <h2>Your first agent starts here</h2>
                <p>
                  Give it a name, define its instructions, then test a customer
                  conversation.
                </p>
                <button
                  className="studio-primary"
                  disabled={atLimit}
                  onClick={() => setAdding(true)}
                >
                  Create your first agent
                </button>
              </section>
            ) : (
              <>
                <div className="studio-agent-meta">
                  <span className="studio-bot">
                    <Bot size={20} />
                  </span>
                  <div>
                    <strong>{config.name}</strong>
                    <span>
                      {current
                        ? `Published v${current.version_number}${detail.active ? "" : " · Paused"}`
                        : "Draft agent"}
                      {hasChanges ? " · Unpublished draft changes" : ""}
                    </span>
                  </div>
                </div>
                <section
                  role="tabpanel"
                  id={`studio-panel-${tab}`}
                  aria-labelledby={`studio-tab-${tab}`}
                >
                  {tab === "configuration" && (
                    <form
                      onSubmit={(event) => {
                        event.preventDefault();
                        mutate("save");
                      }}
                      className="studio-editor"
                    >
                      <fieldset disabled={busy}>
                        <div className="studio-editor-main">
                          <Panel
                            title="Identity & personality"
                            description="Give your agent a clear role and a recognizable voice."
                          >
                            <label>
                              Agent name
                              <input
                                maxLength={80}
                                required
                                value={config.name}
                                onChange={(event) =>
                                  update("name", event.target.value)
                                }
                              />
                            </label>
                            <label>
                              Instructions
                              <textarea
                                aria-label="Instructions"
                                maxLength={2000}
                                rows={6}
                                placeholder="Define the role, tasks and escalation rules."
                                value={config.instructions}
                                onChange={(event) =>
                                  update("instructions", event.target.value)
                                }
                              />
                            </label>
                          </Panel>
                          <Panel
                            title="Response behaviour"
                            description="Set the greeting and how to handle missing information."
                          >
                            <label>
                              Greeting
                              <input
                                maxLength={300}
                                value={config.greeting}
                                onChange={(event) =>
                                  update("greeting", event.target.value)
                                }
                              />
                            </label>
                            <label>
                              Fallback response
                              <textarea
                                aria-label="Fallback response"
                                maxLength={300}
                                rows={2}
                                value={config.fallback_message}
                                onChange={(event) =>
                                  update("fallback_message", event.target.value)
                                }
                              />
                            </label>
                          </Panel>
                        </div>
                        <div className="studio-editor-side">
                          <details className="studio-advanced">
                            <summary>Advanced settings</summary>
                            <Panel
                              title="Business context"
                              description="Verified facts this agent can use in the playground."
                            >
                              <label>
                                Business information
                                <textarea
                                  aria-label="Business information"
                                  maxLength={3000}
                                  rows={5}
                                  placeholder="Add services, products, hours, or approved policies."
                                  value={config.business_context}
                                  onChange={(event) =>
                                    update(
                                      "business_context",
                                      event.target.value,
                                    )
                                  }
                                />
                              </label>
                            </Panel>
                            <Panel
                              title="Intelligence"
                              description="Model, language, and response style."
                            >
                              <label>
                                AI model
                                <select
                                  value={config.model}
                                  onChange={(event) =>
                                    update(
                                      "model",
                                      event.target
                                        .value as AgentConfig["model"],
                                    )
                                  }
                                >
                                  {options.models.map((model) => (
                                    <option key={model} value={model}>
                                      {model
                                        .replace("gemini-", "Gemini ")
                                        .replaceAll("-", " ")}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label>
                                Communication language
                                <select
                                  value={config.language}
                                  onChange={(event) =>
                                    update(
                                      "language",
                                      event.target
                                        .value as AgentConfig["language"],
                                    )
                                  }
                                >
                                  {options.languages.map((language) => (
                                    <option key={language} value={language}>
                                      {language === "auto"
                                        ? "Match the customer’s language"
                                        : language}
                                    </option>
                                  ))}
                                </select>
                              </label>
                              <label>
                                Personality
                                <textarea
                                  aria-label="Personality"
                                  maxLength={300}
                                  rows={2}
                                  value={config.personality}
                                  onChange={(event) =>
                                    update("personality", event.target.value)
                                  }
                                />
                              </label>
                              <label>
                                Response style
                                <select
                                  value={config.response_style}
                                  onChange={(event) =>
                                    update(
                                      "response_style",
                                      event.target
                                        .value as AgentConfig["response_style"],
                                    )
                                  }
                                >
                                  <option value="concise">Concise</option>
                                  <option value="balanced">Balanced</option>
                                  <option value="detailed">Detailed</option>
                                </select>
                              </label>
                            </Panel>
                            <Panel
                              title="Tools & permissions"
                              description="Grant only the capabilities your agent needs."
                            >
                              {options.tools.map((tool) => (
                                <label className="studio-tool" key={tool}>
                                  <input
                                    type="checkbox"
                                    checked={config.tools.includes(tool)}
                                    onChange={(event) =>
                                      update(
                                        "tools",
                                        event.target.checked
                                          ? [...config.tools, tool]
                                          : config.tools.filter(
                                              (item) => item !== tool,
                                            ),
                                      )
                                    }
                                  />
                                  <span>
                                    <strong>{toolCopy[tool][0]}</strong>
                                    <small>{toolCopy[tool][1]}</small>
                                  </span>
                                </label>
                              ))}
                              <p className="studio-help">
                                Playground tools are simulated. Customer
                                messages and business actions need approved
                                integrations.
                              </p>
                            </Panel>
                          </details>
                        </div>
                        <div className="studio-savebar">
                          <span>
                            {dirty
                              ? "You have unsaved changes."
                              : "Your saved draft is ready to test."}
                          </span>
                          <div>
                            {dirty && (
                              <button
                                type="button"
                                className="studio-secondary"
                                onClick={() => {
                                  setConfig({
                                    ...defaultConfig(detail.config.name),
                                    ...detail.config,
                                  });
                                  setError("");
                                }}
                              >
                                Discard changes
                              </button>
                            )}
                            <button
                              className="studio-primary"
                              type={dirty ? "submit" : "button"}
                              onClick={
                                dirty ? undefined : () => setTab("playground")
                              }
                              disabled={busy}
                            >
                              {busy ? (
                                <LoaderCircle size={15} />
                              ) : (
                                <Save size={15} />
                              )}{" "}
                              {dirty
                                ? "Save and test"
                                : "Continue to playground"}
                            </button>
                          </div>
                        </div>
                      </fieldset>
                    </form>
                  )}
                  {tab === "playground" && (
                    <div className="studio-playground">
                      <Panel
                        title="Test a customer conversation"
                        description="Ask a question your customers might ask before you publish."
                      >
                        <p className="studio-sandbox-badge">
                          Sandbox · No customer messages or business actions are
                          sent
                        </p>
                        <div className="studio-test-answer">
                          {test ? (
                            <>
                              <p className="studio-test-question">
                                {test.prompt}
                              </p>
                              <strong>{config.name}</strong>
                              <p>
                                {test.answer ??
                                  (test.state === "pending"
                                    ? "Test pending. Reload this agent shortly."
                                    : "Test failed. Please retry.")}
                              </p>
                              {test.tool_trace.map((trace) => (
                                <small key={trace}>
                                  <ShieldCheck size={13} />
                                  {trace}
                                </small>
                              ))}
                            </>
                          ) : (
                            <div>
                              <Bot size={28} />
                              <h3>Say hello to {config.name}</h3>
                              <p>{config.greeting}</p>
                            </div>
                          )}
                        </div>
                        <form className="studio-test-form" onSubmit={runTest}>
                          <label>
                            Customer message
                            <textarea
                              required
                              maxLength={1000}
                              rows={3}
                              value={prompt}
                              onChange={(event) =>
                                setPrompt(event.target.value)
                              }
                              onKeyDown={submitOnEnter}
                              placeholder="Ask a question your customers might ask…"
                            />
                          </label>
                          <button
                            className="studio-primary"
                            disabled={busy || dirty || !prompt.trim()}
                          >
                            {busy ? (
                              <LoaderCircle size={16} className="studio-spin" />
                            ) : (
                              <Send size={16} />
                            )}{" "}
                            Test agent
                          </button>
                        </form>
                        {dirty && (
                          <p className="studio-help">
                            Save your changes before testing.
                          </p>
                        )}
                      </Panel>
                      <Panel title="Test configuration">
                        <dl className="studio-details">
                          <dt>Model</dt>
                          <dd>{detail.config.model}</dd>
                          <dt>Language</dt>
                          <dd>{detail.config.language}</dd>
                          <dt>Style</dt>
                          <dd>{detail.config.response_style}</dd>
                          <dt>Enabled tools</dt>
                          <dd>
                            {(detail.config.tools ?? [])
                              .map((tool) => toolCopy[tool][0])
                              .join(", ") || "None"}
                          </dd>
                        </dl>
                        <h3>Recent tests</h3>
                        {detail.runs.length ? (
                          (showMoreTests
                            ? detail.runs
                            : detail.runs.slice(0, 3)
                          ).map((run) => (
                            <button
                              className="studio-run"
                              key={run.id}
                              onClick={() => setTest(run)}
                            >
                              <span>{run.prompt}</span>
                              <small>
                                {run.state} ·{" "}
                                {run.latency_ms === null
                                  ? "pending"
                                  : `${(run.latency_ms / 1000).toFixed(1)}s`}
                              </small>
                            </button>
                          ))
                        ) : (
                          <p className="studio-help">
                            Run a playground test to see it here.
                          </p>
                        )}
                        {detail.runs.length > 3 && (
                          <button
                            type="button"
                            className="studio-secondary"
                            aria-expanded={showMoreTests}
                            onClick={() => setShowMoreTests(!showMoreTests)}
                          >
                            {showMoreTests ? "See less" : "See more"}
                          </button>
                        )}
                      </Panel>
                    </div>
                  )}
                  {tab === "history" && (
                    <Panel
                      title="Version history"
                      description="Published snapshots stay immutable. Edit the draft to prepare the next version."
                    >
                      {detail.versions.length ? (
                        detail.versions.map((version) => (
                          <details className="studio-version" key={version.id}>
                            <summary>
                              <strong>Version {version.version_number}</strong>
                              <span>
                                {version.id === detail.published_version
                                  ? "Current"
                                  : "Previous"}
                              </span>
                              <time dateTime={version.published_at}>
                                {new Date(
                                  version.published_at,
                                ).toLocaleString()}
                              </time>
                            </summary>
                            <dl className="studio-details">
                              {Object.entries(version.config).map(
                                ([key, value]) => (
                                  <div key={key}>
                                    <dt>{key.replaceAll("_", " ")}</dt>
                                    <dd>
                                      {Array.isArray(value)
                                        ? value.join(", ") || "None"
                                        : value || "Not specified"}
                                    </dd>
                                  </div>
                                ),
                              )}
                            </dl>
                          </details>
                        ))
                      ) : (
                        <div className="studio-empty">
                          <GitBranch size={28} />
                          <h3>No published versions yet</h3>
                          <p>
                            Test your saved draft, then publish your first
                            version.
                          </p>
                        </div>
                      )}
                    </Panel>
                  )}
                  {tab === "history" && (
                    <>
                      <div className="studio-performance-grid">
                        {[
                          ["Successful tests", detail.performance.completed],
                          ["Failed tests", detail.performance.failed],
                          [
                            "Average response",
                            detail.performance.average_latency_ms === null
                              ? "—"
                              : `${(detail.performance.average_latency_ms / 1000).toFixed(1)}s`,
                          ],
                          ["Simulated handoffs", detail.performance.handoffs],
                        ].map(([label, value]) => (
                          <Panel key={label} title={String(label)}>
                            <strong className="studio-performance-value">
                              {value}
                            </strong>
                          </Panel>
                        ))}
                      </div>
                      <Panel title="Playground usage">
                        <p>
                          {detail.performance.input_tokens.toLocaleString()}{" "}
                          input tokens ·{" "}
                          {detail.performance.output_tokens.toLocaleString()}{" "}
                          output tokens · {detail.performance.pending} pending
                          tests
                        </p>
                        <p className="studio-help">
                          These metrics cover saved playground tests. Live
                          conversation performance will appear after a customer
                          integration is connected.
                        </p>
                      </Panel>
                    </>
                  )}
                </section>
              </>
            ))}
        </main>
      </div>
    </div>
  );
}
