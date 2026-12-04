"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import {
  Activity,
  ArrowRight,
  Bell,
  BookOpen,
  Bot,
  ChevronRight,
  CircleHelp,
  CreditCard,
  LayoutDashboard,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Inbox,
  Workflow,
  Cable,
  Settings,
  Sparkles,
  Users,
} from "lucide-react";
import type {
  PaidDashboard,
  Workspace,
} from "../../../../../packages/contracts/client";
import type { DashboardSetup } from "./page";
import { signOut } from "../../actions";
import { Brand } from "../../brand";
import { GuidedTour, tourSteps } from "./guided-tour";
import "./overview.css";

import { NavigationDrawer } from "../../navigation-drawer";

const navigation = [
  ["dashboard", "Overview", LayoutDashboard],
  ["agents", "Agent Studio", Bot],
  ["leads", "Website leads", Users],
  ["ai-workspace", "Erix assistant", Sparkles],
] as const;
const actionNames: Record<string, string> = {
  "workspace.created": "Workspace created",
  "workspace.renamed": "Business profile updated",
  "agent.created": "Agent created",
  "agent.activated": "Agent activated",
  "agent.paused": "Agent paused",
  "agent.published": "Agent version published",
  "knowledge.created": "Knowledge source added",
  "knowledge.updated": "Knowledge source updated",
  "knowledge.deleted": "Knowledge source removed",
};

function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="db-panel">
      <div className="db-panel-title">
        <h2>{title}</h2>
      </div>
      {children}
    </section>
  );
}

export function BusinessOverview({
  dashboard,
  workspace,
  workspaces,
  setup,
  preview = false,
}: {
  dashboard: PaidDashboard;
  workspace: Workspace;
  workspaces: Workspace[];
  setup?: DashboardSetup | null;
  preview?: boolean;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const router = useRouter();
  const canManage = workspace.role === "owner" || workspace.role === "manager";
  const path = (service: string) =>
    preview && ["dashboard", "ai-workspace", "agents"].includes(service)
      ? `/dev/${service}`
      : `/app/${service}?workspace=${workspace.id}`;
  const next = setup
    ? tourSteps(setup, workspace.id).find((item) => !item.done)
    : null;
  const metrics = [
    {
      label: "Active AI agents",
      value: dashboard.active_agents,
      detail:
        dashboard.agent_limit === null
          ? "Plan limit unavailable"
          : `of ${dashboard.agent_limit} available`,
    },
    {
      label: "Knowledge sources",
      value: setup?.sources ?? null,
      detail: "Indexed workspace content",
    },
    {
      label: "Approved sources",
      value: setup?.approvedSources ?? null,
      detail: "Available to website agents",
    },
    {
      label: "Website leads",
      value: setup?.leads ?? null,
      detail: "Consented visitor enquiries",
    },
  ];
  const date = (value: string) =>
    new Intl.DateTimeFormat("en-IN", {
      dateStyle: "medium",
      timeZone: workspace.timezone,
    }).format(new Date(value));

  const links = (
    <nav className="db-nav" aria-label="Business workspace">
      <div className="db-nav-group">
        <p>Build your agent</p>
        {navigation
          .filter(
            ([service]) =>
              service === "dashboard" ||
              (service === "ai-workspace" && workspace.role === "owner") ||
              (service !== "ai-workspace" && canManage),
          )
          .map(([service, title, Icon]) => (
            <Link
              key={service}
              href={path(service)}
              aria-current={service === "dashboard" ? "page" : undefined}
            >
              <Icon size={17} />
              {title}
            </Link>
          ))}
      </div>
      {!preview && workspace.role !== "viewer" && (
        <div className="db-nav-group">
          <p>Operations</p>
          <Link href={path("inbox")}>
            <Inbox size={17} /> Unified Inbox
          </Link>
          {workspace.role === "owner" && (
            <>
              <Link href={path("workflows")}>
                <Workflow size={17} /> Workflows
              </Link>
              <Link href={path("integrations")}>
                <Cable size={17} /> Integrations
              </Link>
            </>
          )}
        </div>
      )}
      <div className="db-nav-bottom">
        {workspace.role === "owner" && (
          <Link href={path("business")}>
            <BookOpen size={17} />
            Business profile
          </Link>
        )}
        {workspace.role === "owner" && !preview && (
          <Link href={path("billing")}>
            <CreditCard size={17} />
            Billing
          </Link>
        )}
        <Link href={path("settings")}>
          <Settings size={17} />
          Settings
        </Link>
        <Link href="/docs">
          <CircleHelp size={17} />
          Help & resources
        </Link>
      </div>
    </nav>
  );
  const switcher = (
    <label className="db-workspace">
      Workspace
      <select
        aria-label="Switch workspace"
        value={workspace.id}
        onChange={(event) =>
          router.push(`/app/dashboard?workspace=${event.target.value}`)
        }
      >
        {workspaces.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <div
      className={
        collapsed ? "op-site db-shell db-collapsed" : "op-site db-shell"
      }
    >
      <div className="db-mobile-bar">
        <Brand />
        <NavigationDrawer
          title="Business workspace"
          label="Workspace menu"
          breakpoint={850}
        >
          {switcher}
          {links}
          <form action={signOut}>
            <button className="quiet">Sign out</button>
          </form>
        </NavigationDrawer>
      </div>
      <aside
        id="workspace-sidebar"
        className="db-sidebar"
        aria-label="Workspace sidebar"
      >
        <div className="db-brand">
          <Brand />
        </div>
        {switcher}
        {links}
        <div className="db-sidebar-footer">
          <span className="db-avatar">
            {workspace.name.slice(0, 1).toUpperCase()}
          </span>
          <span>
            <strong>{workspace.name}</strong>
            <small>{workspace.role}</small>
          </span>
          <form action={signOut}>
            <button aria-label="Sign out">
              <LogOut size={16} />
            </button>
          </form>
        </div>
      </aside>
      <div className="db-body">
        <header className="db-topbar">
          <div>
            <button
              className="db-collapse"
              aria-controls="workspace-sidebar"
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={() => setCollapsed(!collapsed)}
            >
              {collapsed ? (
                <PanelLeftOpen size={18} />
              ) : (
                <PanelLeftClose size={18} />
              )}
            </button>
            <span>Workspace</span>
            <ChevronRight size={14} />
            <strong>Overview</strong>
          </div>
          <a
            href="#dashboard-alerts"
            className="db-bell"
            aria-label="View alerts and notifications"
          >
            <Bell size={18} />
            {dashboard.alerts.length > 0 && <span className="db-alert-dot" />}
          </a>
        </header>
        <main id="main" className="db-main">
          {preview && (
            <p className="db-demo-notice" role="status">
              Local developer preview · No business data is shown.{" "}
              <Link href="/app/dashboard">Open your signed-in workspace</Link>
            </p>
          )}
          <div className="db-heading">
            <div>
              <p className="db-eyebrow">Your workspace</p>
              <h1>Welcome to {workspace.name}</h1>
              <p>
                Set up a grounded website agent, then watch real activity appear
                here.
              </p>
            </div>
            {canManage && (
              <Link className="db-primary" href={path("agents")}>
                <Bot size={17} />
                Open Agent Studio
              </Link>
            )}
          </div>
          {setup && (
            <section className="db-review" aria-labelledby="db-review-title">
              <div>
                <p className="db-eyebrow">Your first agent</p>
                <h2 id="db-review-title">
                  From business information to a working website assistant.
                </h2>
                <p>
                  Follow the guide once, then return whenever you need to update
                  your agent.
                </p>
                <GuidedTour setup={setup} workspace={workspace.id} />
              </div>
              {next ? (
                <Link className="db-next-step" href={next.href}>
                  <span>Next step</span>
                  <strong>{next.title}</strong>
                  <small>{next.instruction}</small>
                  <span className="db-next-link">
                    {next.action} <ArrowRight size={16} />
                  </span>
                </Link>
              ) : (
                <div className="db-next-step">
                  <span>Setup complete</span>
                  <strong>Your website agent is ready to review.</strong>
                  <small>
                    Open Agent Studio to update and republish it as your
                    business changes.
                  </small>
                </div>
              )}
            </section>
          )}
          <section className="db-metrics" aria-label="Live workspace counts">
            {metrics.map((metric) => (
              <article className="db-metric" key={metric.label}>
                <div>
                  <span>{metric.label}</span>
                </div>
                <strong>
                  {metric.value === null
                    ? "—"
                    : metric.value.toLocaleString("en-IN")}
                </strong>
                <small>
                  {metric.value === null
                    ? "Unavailable for this role"
                    : metric.detail}
                </small>
              </article>
            ))}
          </section>
          <div className="db-bottom-row">
            <Panel title="Recent activity">
              {dashboard.activity.length ? (
                <ul className="db-review-activity">
                  {dashboard.activity.map((item) => (
                    <li key={item.id}>
                      <Activity size={16} />
                      <span>
                        {actionNames[item.action] ??
                          "Workspace activity recorded"}
                      </span>
                      <time dateTime={item.occurred_at}>
                        {date(item.occurred_at)}
                      </time>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="db-review-empty">
                  {dashboard.activity_available
                    ? "Your setup and agent changes will appear here."
                    : "The workspace owner can view activity history."}
                </p>
              )}
            </Panel>
            <div id="dashboard-alerts" tabIndex={-1}>
              <Panel title="Plan and alerts">
                <strong>{dashboard.plan_name}</strong>
                <p className="db-review-empty">
                  {preview
                    ? "Local UI testing workspace"
                    : `Paid through ${date(dashboard.paid_through)}`}
                </p>
                {dashboard.alerts.length ? (
                  <ul className="db-review-alerts">
                    {dashboard.alerts.map((alert) => (
                      <li key={alert}>{alert}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="db-review-empty">
                    No workspace alerts right now.
                  </p>
                )}
                {workspace.role === "owner" && !preview && (
                  <Link className="db-review-link" href={path("billing")}>
                    Manage subscription <ArrowRight size={14} />
                  </Link>
                )}
              </Panel>
            </div>
          </div>
          <footer className="db-footer">
            <span>
              <span className="db-status-dot" />
              Workspace data
            </span>
            <span>Updated {date(dashboard.generated_at)}</span>
          </footer>
        </main>
      </div>
    </div>
  );
}
