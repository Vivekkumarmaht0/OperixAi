"use client";

import { useState } from "react";
import {
  ArrowRight,
  Bell,
  Check,
  ChevronDown,
  Clock3,
  GripVertical,
  History,
  Pause,
  Play,
  Plus,
  ShieldCheck,
  Sparkles,
  Workflow as WorkflowIcon,
  X,
} from "lucide-react";
import type {
  Workflow,
  WorkflowInput,
  WorkflowRun,
  WorkflowNotification,
} from "../../../../../packages/contracts/client";
import { SidebarToggle } from "../../sidebar-toggle";
import "./workflows.css";

type Draft = Required<WorkflowInput>;
const empty: Draft = {
  name: "",
  trigger_kind: "manual",
  condition_contains: "",
  notification_text: "",
  requires_approval: false,
  enabled: false,
};
const templates: { name: string; description: string; draft: Draft }[] = [
  {
    name: "New enquiry alert",
    description: "Notify your team when a website enquiry arrives.",
    draft: {
      name: "New enquiry alert",
      trigger_kind: "inbox_created",
      condition_contains: "",
      notification_text: "A new website enquiry needs review.",
      requires_approval: false,
      enabled: false,
    },
  },
  {
    name: "Urgent review",
    description: "Filter urgent enquiries and request owner approval.",
    draft: {
      name: "Urgent enquiry review",
      trigger_kind: "inbox_created",
      condition_contains: "urgent",
      notification_text: "Review the urgent website enquiry.",
      requires_approval: true,
      enabled: false,
    },
  },
  {
    name: "Manual checklist",
    description: "Run an internal notification when you choose.",
    draft: {
      name: "Manual team reminder",
      trigger_kind: "manual",
      condition_contains: "",
      notification_text: "Review the team checklist.",
      requires_approval: false,
      enabled: false,
    },
  },
];

function draftFrom(workflow: Workflow): Draft {
  return {
    name: workflow.name,
    trigger_kind:
      workflow.trigger_kind === "inbox_created" ? "inbox_created" : "manual",
    condition_contains: workflow.condition_contains,
    notification_text: workflow.notification_text,
    requires_approval: workflow.requires_approval,
    enabled: workflow.enabled,
  };
}

export function WorkflowStudio({
  workspace,
  name,
  initial,
  initialRuns,
  initialNotifications,
}: {
  workspace: string;
  name: string;
  initial: Workflow[];
  initialRuns: WorkflowRun[];
  initialNotifications: WorkflowNotification[];
}) {
  const [workflows, setWorkflows] = useState(initial);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [runs, setRuns] = useState(initialRuns);
  const [notifications, setNotifications] = useState(initialNotifications);
  const [selected, setSelected] = useState(initial[0]?.id ?? "");
  const [draft, setDraft] = useState<Draft>(
    initial[0] ? draftFrom(initial[0]) : empty,
  );
  const [sample, setSample] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const active = workflows.find((item) => item.id === selected);

  async function request(method: string, payload?: object, view = "") {
    const response = await fetch(
      `/api/workflows?workspace=${workspace}${view}`,
      {
        method,
        headers: payload ? { "Content-Type": "application/json" } : undefined,
        body: payload ? JSON.stringify({ workspace, ...payload }) : undefined,
      },
    );
    const data = await response.json();
    if (!response.ok)
      throw new Error(data.error ?? "Workflow service is unavailable.");
    return data;
  }

  async function refresh(id = selected) {
    const [nextWorkflows, nextRuns, nextNotifications] = (await Promise.all([
      request("GET"),
      request("GET", undefined, "&view=runs"),
      request("GET", undefined, "&view=notifications"),
    ])) as [Workflow[], WorkflowRun[], WorkflowNotification[]];
    setWorkflows(nextWorkflows);
    setRuns(nextRuns);
    setNotifications(nextNotifications);
    setSelected(id);
  }

  function choose(workflow: Workflow) {
    setSelected(workflow.id);
    setDraft(draftFrom(workflow));
    setError("");
    setNotice("");
  }
  function start(template?: Draft) {
    setSelected("");
    setDraft({ ...(template ?? empty) });
    setError("");
    setNotice("");
  }
  async function act(
    operation: () => Promise<unknown>,
    success: string,
    id = selected,
  ) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await operation();
      await refresh(id);
      setNotice(success);
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "The action could not be completed.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = active
        ? ((await request("PATCH", {
            workflow: active.id,
            input: { ...draft, revision: active.revision },
          })) as Workflow)
        : ((await request("POST", {
            operation: "create",
            key: crypto.randomUUID(),
            input: draft,
          })) as Workflow);
      await refresh(result.id);
      setDraft(draftFrom(result));
      setNotice("Workflow saved.");
    } catch (reason) {
      setError(
        reason instanceof Error ? reason.message : "Could not save workflow.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function toggle(workflow: Workflow) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const updated = (await request("PATCH", {
        workflow: workflow.id,
        input: {
          ...draftFrom(workflow),
          enabled: !workflow.enabled,
          revision: workflow.revision,
        },
      })) as Workflow;
      await refresh(workflow.id);
      setDraft(draftFrom(updated));
      setNotice(updated.enabled ? "Workflow activated." : "Workflow paused.");
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "Could not change workflow state.",
      );
    } finally {
      setBusy(false);
    }
  }
  function drop(event: React.DragEvent) {
    event.preventDefault();
    const step = event.dataTransfer.getData("text/plain");
    if (step === "condition" && !draft.condition_contains)
      setDraft({ ...draft, condition_contains: "urgent" });
    if (step === "approval") setDraft({ ...draft, requires_approval: true });
  }
  const pending = runs.filter((run) => run.state === "pending_approval");

  return (
    <div className="wf-page">
      <header className="wf-hero">
        <div>
          <p className="wf-eyebrow">
            <WorkflowIcon size={15} /> OPERIX / AUTOMATION
          </p>
          <h1>Workflows</h1>
          <p>
            Build a clear path from a business event to an internal action.
            Every run stays inside {name}.
          </p>
        </div>
        <button onClick={() => start()}>
          <Plus size={17} /> New workflow
        </button>
      </header>
      <div className="wf-stats">
        <div>
          <strong>{workflows.length}</strong>
          <span>Saved workflows</span>
        </div>
        <div>
          <strong>{workflows.filter((item) => item.enabled).length}</strong>
          <span>Active rules</span>
        </div>
        <div>
          <strong>{pending.length}</strong>
          <span>Awaiting approval</span>
        </div>
        <div>
          <strong>{notifications.length}</strong>
          <span>Internal alerts</span>
        </div>
      </div>
      {error && (
        <p className="wf-error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="wf-success" role="status">
          {notice}
        </p>
      )}
      <div className={`wf-layout${sidebarOpen ? "" : " wf-collapsed"}`}>
        <aside
          id="workflow-sidebar"
          className="wf-sidebar"
          hidden={!sidebarOpen}
        >
          <div className="wf-panel-head">
            <h2>My workflows</h2>
            <span>{workflows.length}</span>
          </div>
          {workflows.length === 0 && (
            <p className="wf-empty">Choose a template or create a workflow.</p>
          )}
          {workflows.map((item) => (
            <button
              key={item.id}
              className={
                selected === item.id ? "wf-list-item selected" : "wf-list-item"
              }
              onClick={() => choose(item)}
            >
              <span className="wf-list-icon">
                <WorkflowIcon size={17} />
              </span>
              <span>
                <strong>{item.name}</strong>
                <small>
                  {item.trigger_kind === "manual"
                    ? "Manual"
                    : "New website enquiry"}{" "}
                  · {item.enabled ? "Active" : "Paused"}
                </small>
              </span>
            </button>
          ))}
          <div className="wf-template-block">
            <p className="wf-eyebrow">START FASTER</p>
            <h3>Templates</h3>
            {templates.map((template) => (
              <button key={template.name} onClick={() => start(template.draft)}>
                <Sparkles size={16} />
                <span>
                  <strong>{template.name}</strong>
                  <small>{template.description}</small>
                </span>
                <ArrowRight size={15} />
              </button>
            ))}
          </div>
        </aside>
        <section className="wf-main">
          <div className="wf-main-heading">
            <SidebarToggle
              controls="workflow-sidebar"
              expanded={sidebarOpen}
              onToggle={() => setSidebarOpen((open) => !open)}
            />
            <div>
              <p className="wf-eyebrow">VISUAL BUILDER</p>
              <h2>{active ? "Edit workflow" : "New workflow"}</h2>
            </div>
            <span>{active ? `Revision ${active.revision}` : "Draft"}</span>
          </div>
          <div className="wf-builder">
            <div className="wf-palette">
              <strong>Add a step</strong>
              <p>Select a step to add it to the workflow.</p>
              <button
                draggable
                onDragStart={(event) =>
                  event.dataTransfer.setData("text/plain", "condition")
                }
                onClick={() =>
                  setDraft({
                    ...draft,
                    condition_contains: draft.condition_contains || "urgent",
                  })
                }
              >
                <GripVertical size={16} /> Keyword condition
              </button>
              <button
                draggable
                onDragStart={(event) =>
                  event.dataTransfer.setData("text/plain", "approval")
                }
                onClick={() => setDraft({ ...draft, requires_approval: true })}
              >
                <GripVertical size={16} /> Owner approval
              </button>
            </div>
            <div
              className="wf-canvas"
              onDragOver={(event) => event.preventDefault()}
              onDrop={drop}
              aria-label="Workflow canvas"
            >
              <div className="wf-step">
                <span className="wf-step-dot orange">
                  <Play size={15} />
                </span>
                <div>
                  <small>01 / TRIGGER</small>
                  <strong>
                    {draft.trigger_kind === "manual"
                      ? "Run manually"
                      : "New website enquiry"}
                  </strong>
                  <p>
                    {draft.trigger_kind === "manual"
                      ? "Start this workflow on demand."
                      : "Runs when a website conversation is created in Operix."}
                  </p>
                </div>
              </div>
              {draft.condition_contains && (
                <div className="wf-step">
                  <span className="wf-step-dot">
                    <ChevronDown size={16} />
                  </span>
                  <div>
                    <small>02 / CONDITION</small>
                    <strong>
                      Message includes “{draft.condition_contains}”
                    </strong>
                    <p>
                      Matching ignores letter case. Other enquiries are recorded
                      as skipped.
                    </p>
                  </div>
                  <button
                    aria-label="Remove condition"
                    onClick={() =>
                      setDraft({ ...draft, condition_contains: "" })
                    }
                  >
                    <X size={16} />
                  </button>
                </div>
              )}
              {draft.requires_approval && (
                <div className="wf-step">
                  <span className="wf-step-dot">
                    <ShieldCheck size={16} />
                  </span>
                  <div>
                    <small>APPROVAL</small>
                    <strong>Wait for workspace owner</strong>
                    <p>The notification is held until an owner approves it.</p>
                  </div>
                  <button
                    aria-label="Remove approval"
                    onClick={() =>
                      setDraft({ ...draft, requires_approval: false })
                    }
                  >
                    <X size={16} />
                  </button>
                </div>
              )}
              <div className="wf-step">
                <span className="wf-step-dot orange">
                  <Bell size={16} />
                </span>
                <div>
                  <small>FINAL / ACTION</small>
                  <strong>Save an internal notification</strong>
                  <p>No message is sent to a customer or external provider.</p>
                </div>
              </div>
            </div>
          </div>
          <form className="wf-form" onSubmit={save}>
            <div className="wf-form-head">
              <h3>Configure workflow</h3>
              <span>Changes take effect after saving</span>
            </div>
            <div className="wf-fields">
              <label>
                Workflow name
                <input
                  required
                  maxLength={120}
                  value={draft.name}
                  onChange={(event) =>
                    setDraft({ ...draft, name: event.target.value })
                  }
                  placeholder="e.g. Urgent enquiry review"
                />
              </label>
              <label>
                Trigger
                <select
                  value={draft.trigger_kind}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      trigger_kind: event.target.value as Draft["trigger_kind"],
                    })
                  }
                >
                  <option value="manual">Run manually</option>
                  <option value="inbox_created">New website enquiry</option>
                </select>
              </label>
              <label>
                Keyword condition <small>Optional</small>
                <input
                  maxLength={100}
                  value={draft.condition_contains}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      condition_contains: event.target.value,
                    })
                  }
                  placeholder="Only when message contains…"
                />
              </label>
              <label>
                Internal notification
                <textarea
                  required
                  maxLength={500}
                  rows={3}
                  value={draft.notification_text}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      notification_text: event.target.value,
                    })
                  }
                  placeholder="What should the team see?"
                />
              </label>
            </div>
            <div className="wf-toggles">
              <label>
                <input
                  type="checkbox"
                  checked={draft.requires_approval}
                  onChange={(event) =>
                    setDraft({
                      ...draft,
                      requires_approval: event.target.checked,
                    })
                  }
                />{" "}
                Require owner approval
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={draft.enabled}
                  onChange={(event) =>
                    setDraft({ ...draft, enabled: event.target.checked })
                  }
                />{" "}
                Active after saving
              </label>
            </div>
            <div className="wf-actions">
              <button disabled={busy} className="wf-primary">
                <Check size={16} />{" "}
                {busy ? "Saving…" : active ? "Save changes" : "Create workflow"}
              </button>
              {active && (
                <button
                  type="button"
                  disabled={
                    busy ||
                    JSON.stringify(draft) !== JSON.stringify(draftFrom(active))
                  }
                  className="wf-secondary"
                  title="Save edits before changing activation"
                  onClick={() => toggle(active)}
                >
                  {active.enabled ? <Pause size={16} /> : <Play size={16} />}{" "}
                  {active.enabled ? "Pause" : "Activate"}
                </button>
              )}
            </div>
          </form>
          {active?.trigger_kind === "manual" && (
            <section className="wf-run-panel">
              <div>
                <h3>Run this workflow</h3>
                <p>
                  Enter sample text for the condition. The result and any
                  internal notification are saved.
                </p>
              </div>
              <div>
                <input
                  value={sample}
                  maxLength={500}
                  onChange={(event) => setSample(event.target.value)}
                  placeholder="Optional sample message"
                  aria-label="Sample message"
                />
                <button
                  disabled={busy || !active.enabled}
                  onClick={() =>
                    act(
                      () =>
                        request("POST", {
                          operation: "run",
                          workflow: active.id,
                          key: crypto.randomUUID(),
                          sample_text: sample,
                        }),
                      "Workflow run recorded.",
                    )
                  }
                >
                  <Play size={15} /> Run now
                </button>
              </div>
            </section>
          )}
          <section className="wf-coming">
            <div>
              <Clock3 size={18} />
              <strong>Scheduled tasks</strong>
              <span>Not available</span>
            </div>
            <p>
              Recurring execution needs a durable scheduler and scoped worker.
              You can still run manual workflows and use website enquiry
              triggers.
            </p>
            <div>
              <Bell size={18} />
              <strong>External notifications</strong>
              <span>Not available</span>
            </div>
            <p>
              Email, WhatsApp and other sends require a verified provider
              connection and delivery controls.
            </p>
          </section>
        </section>
      </div>
      <div className="wf-bottom">
        <section>
          <div className="wf-panel-head">
            <h2>
              <ShieldCheck size={18} /> Approval centre
            </h2>
            <span>{pending.length} pending</span>
          </div>
          {pending.length === 0 ? (
            <p className="wf-empty">No workflow actions need approval.</p>
          ) : (
            pending.map((run) => (
              <article key={run.id} className="wf-approval">
                <div>
                  <strong>
                    {workflows.find((item) => item.id === run.workflow_id)
                      ?.name ?? "Workflow"}
                  </strong>
                  <small>
                    {new Date(run.created_at).toLocaleString("en-IN")}
                  </small>
                </div>
                <div>
                  <button
                    disabled={busy}
                    onClick={() =>
                      act(
                        () =>
                          request("POST", {
                            operation: "decide",
                            run: run.id,
                            approve: false,
                          }),
                        "Run rejected.",
                      )
                    }
                  >
                    Reject
                  </button>
                  <button
                    disabled={busy}
                    onClick={() =>
                      act(
                        () =>
                          request("POST", {
                            operation: "decide",
                            run: run.id,
                            approve: true,
                          }),
                        "Run approved and notification saved.",
                      )
                    }
                  >
                    Approve
                  </button>
                </div>
              </article>
            ))
          )}
        </section>
        <section>
          <div className="wf-panel-head">
            <h2>
              <History size={18} /> Execution history
            </h2>
            <span>Latest {runs.length}</span>
          </div>
          {runs.length === 0 ? (
            <p className="wf-empty">No workflow runs yet.</p>
          ) : (
            <div className="wf-history">
              {runs.slice(0, 15).map((run) => (
                <article key={run.id}>
                  <span className={`wf-state ${run.state}`}>
                    {run.state.replaceAll("_", " ")}
                  </span>
                  <div>
                    <strong>
                      {workflows.find((item) => item.id === run.workflow_id)
                        ?.name ?? "Workflow"}
                    </strong>
                    <small>
                      {run.trigger_kind === "manual"
                        ? "Manual"
                        : "Website enquiry"}{" "}
                      · {new Date(run.created_at).toLocaleString("en-IN")}
                    </small>
                  </div>
                  {run.state === "failed" && (
                    <button
                      disabled={busy || run.attempts >= 5}
                      onClick={() =>
                        act(
                          () =>
                            request("POST", {
                              operation: "retry",
                              run: run.id,
                            }),
                          "Run retried.",
                        )
                      }
                    >
                      Retry
                    </button>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
        <section>
          <div className="wf-panel-head">
            <h2>
              <Bell size={18} /> Internal notifications
            </h2>
            <span>{notifications.length}</span>
          </div>
          {notifications.length === 0 ? (
            <p className="wf-empty">No notifications yet.</p>
          ) : (
            <div className="wf-notifications">
              {notifications.slice(0, 10).map((item) => (
                <article key={item.id}>
                  <span />
                  <div>
                    <p>{item.body}</p>
                    <small>
                      {new Date(item.created_at).toLocaleString("en-IN")}
                    </small>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
