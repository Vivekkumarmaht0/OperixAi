import { randomUUID } from "node:crypto";
import Link from "next/link";
import { ArrowUpRight, CreditCard, ListChecks, Users } from "lucide-react";
import { api, ApiError } from "../../api-client";
import { PrivatePage, requireSession } from "../../session";
import { dashboardPath, settingsPath } from "../../routes";
import { PageHeading } from "../../page-frame";
import {
  inviteMember,
  joinWorkspace,
  removeMember,
  renameWorkspace,
} from "../../actions";
import { ActionForm } from "../../form";
import type { Workspace } from "../../../../../packages/contracts/client";

export const dynamic = "force-dynamic";

function Controls() {
  return (
    <section className="op-workspace-controls">
      <details className="card op-workspace-card op-workspace-details">
        <summary>Join with an invitation</summary>
        <ActionForm action={joinWorkspace} submit="Join workspace" secondary>
          <label>
            Invitation code
            <textarea name="code" required rows={3} />
          </label>
        </ActionForm>
      </details>
    </section>
  );
}

async function Team({ workspace }: { workspace: Workspace }) {
  const client = await api();
  const [members, events] = await Promise.all([
    client.listMembers(workspace.id),
    client.recentAudit(workspace.id),
  ]);
  const hidden = <input type="hidden" name="workspace" value={workspace.id} />;
  return (
    <>
      <section className="card op-workspace-card">
        <h2 className="op-icon-heading">
          <Users size={20} />
          Team members
        </h2>
        <ul className="members">
          {members.map((member) => (
            <li key={member.user_id}>
              <div>
                <strong>{member.role}</strong>
                <small>{member.user_id}</small>
              </div>
              {member.role !== "owner" && (
                <ActionForm
                  action={removeMember}
                  submit="Remove"
                  secondary
                  afterSuccess="reload"
                >
                  {hidden}
                  <input type="hidden" name="member" value={member.user_id} />
                </ActionForm>
              )}
            </li>
          ))}
        </ul>
        <details>
          <summary>Invite a team member</summary>
          <ActionForm
            action={inviteMember}
            submit="Create invitation"
            afterSuccess="refresh"
          >
            {hidden}
            <input type="hidden" name="key" value={randomUUID()} />
            <label>
              Staff email
              <input type="email" name="email" required />
            </label>
            <label>
              Role
              <select name="role" defaultValue="viewer">
                <option value="viewer">Viewer</option>
                <option value="support">Support</option>
                <option value="manager">Manager</option>
              </select>
            </label>
          </ActionForm>
        </details>
      </section>
      <details className="card op-workspace-card op-workspace-details">
        <summary>Workspace settings</summary>
        <ActionForm
          action={renameWorkspace}
          submit="Save name"
          secondary
          afterSuccess="reload"
        >
          {hidden}
          <label>
            Workspace name
            <input
              name="name"
              defaultValue={workspace.name}
              maxLength={100}
              required
            />
          </label>
        </ActionForm>
      </details>
      <details className="card op-workspace-card op-workspace-details">
        <summary>Recent activity</summary>
        <ul>
          {events.map((event) => (
            <li key={event.id}>
              {event.action.replaceAll(".", " ")}{" "}
              <small>
                {new Intl.DateTimeFormat("en-IN", {
                  dateStyle: "medium",
                  timeStyle: "short",
                  timeZone: workspace.timezone,
                }).format(new Date(event.occurred_at))}{" "}
                · {workspace.timezone}
              </small>
            </li>
          ))}
        </ul>
      </details>
    </>
  );
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string | string[] }>;
}) {
  const value = (await searchParams).workspace;
  const selected = typeof value === "string" ? value : undefined;
  const session = await requireSession(settingsPath(selected));
  let workspaces: Workspace[];
  let active: Workspace | undefined;
  let team;
  try {
    const { client } = session;
    workspaces = session.workspaces;
    const id = selected ?? workspaces[0]?.id;
    if (id) active = await client.getWorkspace(id);
    if (active?.role === "owner") team = await Team({ workspace: active });
  } catch (e) {
    return (
      <PrivatePage>
        <PageHeading label="Workspace access" title="Workspace unavailable" />
        <section className="op-soft-panel op-access-panel">
          <p role="alert">
            {e instanceof ApiError ? e.message : "Try again in a moment."}
          </p>
          <Link href={settingsPath()} className="op-text-link">
            Return to settings <ArrowUpRight size={16} />
          </Link>
        </section>
      </PrivatePage>
    );
  }
  return (
    <PrivatePage>
      <PageHeading
        label="Account"
        title="Account settings"
        description="Manage your subscription and team."
      />
      <div className="op-access-panel">
        <section className="op-workspace-main">
          {active ? (
            <>
              <section className="card op-workspace-profile">
                <p className="op-kicker">
                  <span />
                  Workspace profile
                </p>
                <h2>{active.name}</h2>
                <dl>
                  <div>
                    <dt>Your role</dt>
                    <dd>{active.role}</dd>
                  </div>
                  <div>
                    <dt>Time zone</dt>
                    <dd>{active.timezone}</dd>
                  </div>
                  <div>
                    <dt>Currency</dt>
                    <dd>{active.currency}</dd>
                  </div>
                </dl>
                <Link href={dashboardPath(active.id)} className="op-text-link">
                  Open dashboard <ArrowUpRight size={16} />
                </Link>
              </section>
              {active.role === "owner" && (
                <Link
                  className="op-workspace-billing"
                  href={`/app/billing?workspace=${encodeURIComponent(active.id)}`}
                >
                  <CreditCard size={19} />
                  Billing <ArrowUpRight size={15} />
                </Link>
              )}
              {team}
            </>
          ) : (
            <section className="card op-workspace-card">
              <span className="op-icon-tile">
                <ListChecks size={20} />
              </span>
              <h2>Your account is ready</h2>
              <p>
                Choose a plan to get started, or join your team with an
                invitation.
              </p>
            </section>
          )}
        </section>
        <Controls />
      </div>
    </PrivatePage>
  );
}
