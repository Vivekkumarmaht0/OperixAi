import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AccessPage } from "../../access-page";
import { ApiError } from "../../api-client";
import { checkoutPath, planId } from "../../routes";
import { PrivatePage, requireSession } from "../../session";
import { IntegrationHub } from "./integration-hub";

export default async function IntegrationsPage({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string | string[] }>;
}) {
  const requested = (await searchParams).workspace;
  const id = planId(requested);
  const { client, workspaces } = await requireSession(
    id ? `/app/integrations?workspace=${id}` : "/app/integrations",
  );
  const workspace =
    requested === undefined
      ? workspaces.find((item) => item.role === "owner")
      : workspaces.find((item) => item.id === id);
  if (requested !== undefined && !workspace) notFound();
  if (!workspace) redirect("/onboarding");

  let overview;
  let accessError: ApiError | undefined;
  try {
    overview = await client.getIntegrationOverview(workspace.id);
  } catch (error) {
    if (!(error instanceof ApiError) || ![402, 403].includes(error.status))
      throw error;
    accessError = error;
  }
  if (accessError) {
    return (
      <AccessPage title="Integrations">
        <p role="alert">{accessError.message}</p>
        <Link
          className="op-text-link"
          href={
            workspace.role === "owner"
              ? checkoutPath(undefined, workspace.id)
              : "/pricing"
          }
        >
          View plans
        </Link>
      </AccessPage>
    );
  }
  return (
    <PrivatePage
      back={{
        href: `/app/dashboard?workspace=${workspace.id}`,
        label: "Back to dashboard",
      }}
    >
      <IntegrationHub workspace={workspace} overview={overview!} />
    </PrivatePage>
  );
}
