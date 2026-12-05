import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessPage } from "../../access-page";
import { ApiError } from "../../api-client";
import { checkoutPath, planId } from "../../routes";
import { requireSession } from "../../session";
import { KnowledgeBase } from "../knowledge/knowledge-base";
import { Studio } from "./studio";

export default async function AgentPage({
  searchParams,
}: {
  searchParams: Promise<{
    workspace?: string | string[];
    step?: string;
    agent?: string;
  }>;
}) {
  const { workspace: requested, step, agent } = await searchParams;
  const id = planId(requested);
  const { client, workspaces } = await requireSession(
    id ? `/app/agents?workspace=${id}` : "/app/agents",
  );
  const workspace =
    requested === undefined
      ? workspaces[0]
      : workspaces.find((item) => item.id === id);
  if (requested !== undefined && !workspace) notFound();
  if (!workspace)
    return (
      <AccessPage title="Agent Studio">
        <p>A verified subscription is required.</p>
        <Link href="/pricing">View plans</Link>
      </AccessPage>
    );
  const result = await Promise.all([
    client.listAgents(workspace.id),
    client.getQuotaUsage(workspace.id),
    client.getAgentOptions(workspace.id),
  ]).catch((error: unknown) => {
    if (error instanceof ApiError && [402, 403].includes(error.status))
      return error;
    throw error;
  });
  if (result instanceof ApiError) {
    return (
      <AccessPage title="Agent Studio">
        <p className="lead">{result.message}</p>
        <Link
          href={
            workspace.role === "owner"
              ? checkoutPath(undefined, workspace.id)
              : "/pricing"
          }
          className="op-text-link"
        >
          View plans
        </Link>
      </AccessPage>
    );
  }
  const [agents, quota, options] = result;
  const selected = agents.find((item) => item.id === planId(agent));
  const initialStep =
    step === "knowledge"
      ? "knowledge"
      : selected
        ? step === "playground"
          ? "playground"
          : "configuration"
        : "home";
  const [sources, crawls, profile, initial] = await Promise.all([
    client.listKnowledge(workspace.id),
    client.listKnowledgeCrawls(workspace.id),
    workspace.role === "owner"
      ? client.getBusinessProfile(workspace.id).catch(() => null)
      : null,
    selected ? client.getAgentStudio(workspace.id, selected.id) : null,
  ]);
  return (
    <Studio
      key={`${workspace.id}:${selected?.id ?? ""}:${initialStep}`}
      workspace={workspace.id}
      name={workspace.name}
      agents={agents}
      quota={quota}
      options={options}
      initial={initial}
      initialStep={initialStep}
      knowledge={
        <KnowledgeBase
          workspace={workspace.id}
          role={workspace.role}
          initial={sources}
          initialCrawls={crawls}
          website={profile?.website_url ?? ""}
        />
      }
      canUseAssistant={workspace.role === "owner"}
      canDelete={workspace.role === "owner"}
    />
  );
}
