import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AccessPage } from "../../access-page";
import { ApiError } from "../../api-client";
import { checkoutPath, planId, settingsPath } from "../../routes";
import { requireSession } from "../../session";
import { BusinessOverview } from "./overview";

export type DashboardSetup = {
  profile: boolean | null;
  website: boolean | null;
  sources: number | null;
  approvedSources: number | null;
  agents: number | null;
  testedAgents: number | null;
  publishedAgents: number | null;
  widgetAgent: string | null;
  leads: number | null;
};

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string | string[] }>;
}) {
  const { workspace: requested } = await searchParams;
  const id = planId(requested);
  const { client, workspaces } = await requireSession(
    id ? `/app/dashboard?workspace=${id}` : "/app/dashboard",
  );
  const workspace =
    requested === undefined
      ? workspaces[0]
      : workspaces.find((item) => item.id === id);
  if (requested !== undefined && !workspace) notFound();
  if (!workspace) redirect("/onboarding");
  let dashboard;
  try {
    dashboard = await client.getPaidDashboard(workspace.id);
  } catch (error) {
    if (!(error instanceof ApiError) || ![402, 403].includes(error.status))
      throw error;
    if (error.status === 402) {
      redirect(
        workspace.role === "owner"
          ? `/app/billing?workspace=${workspace.id}`
          : "/pricing",
      );
    }
    return (
      <AccessPage title="Dashboard" label="Subscription access">
        <p className="lead">{error.message}</p>
        {workspace.role === "owner" ? (
          <Link
            className="site-button primary"
            href={checkoutPath(undefined, workspace.id)}
          >
            Choose a plan
          </Link>
        ) : (
          <p>Ask your workspace owner about access.</p>
        )}
        <p>
          <Link className="op-text-link" href={settingsPath(workspace.id)}>
            Workspace settings
          </Link>
        </p>
      </AccessPage>
    );
  }
  let setup: DashboardSetup | null = null;
  if (workspace.role === "owner") {
    const [profile, sources, agents, leads] = await Promise.allSettled([
      client.getBusinessProfile(workspace.id),
      client.listKnowledge(workspace.id),
      client.listAgents(workspace.id),
      client.listWidgetLeads(workspace.id),
    ]);
    const registered = agents.status === "fulfilled" ? agents.value : [];
    const published = await Promise.allSettled(
      registered.map((agent) => client.getAgentStudio(workspace.id, agent.id)),
    );
    const publishedIds = published.flatMap((result) =>
      result.status === "fulfilled" && result.value.published_version
        ? [result.value.id]
        : [],
    );
    const testedAgents = published.filter(
      (result) =>
        result.status === "fulfilled" && result.value.performance.completed > 0,
    ).length;
    const deployments = await Promise.allSettled(
      publishedIds.map((agent) =>
        client.getWidgetDeployment(workspace.id, agent),
      ),
    );
    setup = {
      profile:
        profile.status === "fulfilled"
          ? Boolean(profile.value.completed_at)
          : null,
      website:
        profile.status === "fulfilled"
          ? Boolean(profile.value.website_url)
          : null,
      sources: sources.status === "fulfilled" ? sources.value.length : null,
      approvedSources:
        sources.status === "fulfilled"
          ? sources.value.filter((source) => source.agent_visible).length
          : null,
      agents: agents.status === "fulfilled" ? agents.value.length : null,
      testedAgents: agents.status === "fulfilled" ? testedAgents : null,
      publishedAgents:
        agents.status === "fulfilled" ? publishedIds.length : null,
      widgetAgent:
        deployments.flatMap((result, index) =>
          result.status === "fulfilled" && result.value?.enabled
            ? [publishedIds[index]]
            : [],
        )[0] ?? null,
      leads: leads.status === "fulfilled" ? leads.value.length : null,
    };
  }
  return (
    <BusinessOverview
      dashboard={dashboard}
      workspace={workspace}
      workspaces={workspaces}
      setup={setup}
    />
  );
}
