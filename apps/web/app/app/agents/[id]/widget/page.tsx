import { notFound } from "next/navigation";
import { PrivatePage, requireSession } from "../../../../session";
import { planId } from "../../../../routes";
import { WidgetInstall } from "./widget-install";

export default async function WidgetInstallPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ workspace?: string }>;
}) {
  const id = planId((await params).id);
  const workspaceId = planId((await searchParams).workspace);
  if (!id || !workspaceId) notFound();
  const { client, workspaces } = await requireSession("/app/agents");
  const workspace = workspaces.find(
    (item) =>
      item.id === workspaceId && ["owner", "manager"].includes(item.role),
  );
  if (!workspace) notFound();
  const [studio, deployment, profile] = await Promise.all([
    client.getAgentStudio(workspaceId, id),
    client.getWidgetDeployment(workspaceId, id),
    client.getBusinessProfile(workspaceId).catch(() => null),
  ]);
  return (
    <PrivatePage
      back={{
        href: `/app/agents?workspace=${workspaceId}`,
        label: "Back to Agent Studio",
      }}
    >
      <div className="op-widget-install">
        <span className="eyebrow">Website channel</span>
        <h1>Install {studio.config.name} on your website.</h1>
        <p>
          Publish the agent, connect your public HTTPS website in your business
          profile, then add one script to your site.
        </p>
        <WidgetInstall
          workspace={workspaceId}
          agent={id}
          published={Boolean(studio.published_version)}
          canDeploy={workspace.role === "owner"}
          website={profile?.website_url ?? null}
          initial={deployment}
          origin={process.env.WEB_ORIGIN ?? ""}
        />
      </div>
    </PrivatePage>
  );
}
