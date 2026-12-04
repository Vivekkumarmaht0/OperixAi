import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AccessPage } from "../../access-page";
import { ApiError } from "../../api-client";
import { checkoutPath, planId, settingsPath } from "../../routes";
import { requireSession } from "../../session";
import { BusinessOverview } from "./overview";

export type DashboardCounts = {
  sources: number | null;
  approvedSources: number | null;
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
  let counts: DashboardCounts | null = null;
  if (workspace.role === "owner") {
    const [sources, leads] = await Promise.allSettled([
      client.listKnowledge(workspace.id),
      client.listWidgetLeads(workspace.id),
    ]);
    counts = {
      sources: sources.status === "fulfilled" ? sources.value.length : null,
      approvedSources:
        sources.status === "fulfilled"
          ? sources.value.filter((source) => source.agent_visible).length
          : null,
      leads: leads.status === "fulfilled" ? leads.value.length : null,
    };
  }
  return (
    <BusinessOverview
      dashboard={dashboard}
      workspace={workspace}
      workspaces={workspaces}
      counts={counts}
    />
  );
}
