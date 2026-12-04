import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { developerPreviewEnabled } from "../../developer-preview";
import { BusinessOverview } from "../../app/dashboard/overview";

export const metadata: Metadata = {
  title: "Developer dashboard preview",
  robots: { index: false, follow: false },
};

export default function DeveloperDashboard() {
  if (!developerPreviewEnabled()) notFound();
  const workspace = {
    id: "00000000-0000-4000-8000-000000000001",
    name: "My Business",
    slug: "developer-preview",
    timezone: "Asia/Kolkata",
    currency: "INR",
    role: "owner" as const,
  };
  return (
    <BusinessOverview
      preview
      workspace={workspace}
      workspaces={[workspace]}
      setup={{
        profile: false,
        website: false,
        sources: 0,
        approvedSources: 0,
        agents: 0,
        testedAgents: 0,
        publishedAgents: 0,
        widgetAgent: null,
        leads: 0,
      }}
      dashboard={{
        workspace_id: workspace.id,
        workspace_name: workspace.name,
        plan_name: "Developer preview",
        paid_through: new Date().toISOString(),
        generated_at: new Date().toISOString(),
        active_agents: 0,
        agent_limit: 1,
        activity: [],
        activity_available: true,
        alerts: [],
      }}
    />
  );
}
