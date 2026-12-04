import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AccessPage } from "../../access-page";
import { ApiError } from "../../api-client";
import { checkoutPath, planId } from "../../routes";
import { PrivatePage, requireSession } from "../../session";
import { WorkflowStudio } from "./workflow-studio";

export default async function WorkflowsPage({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string | string[] }>;
}) {
  const requested = (await searchParams).workspace;
  const id = planId(requested);
  const { client, workspaces } = await requireSession(
    id ? `/app/workflows?workspace=${id}` : "/app/workflows",
  );
  const workspace =
    requested === undefined
      ? workspaces.find((item) => item.role === "owner")
      : workspaces.find((item) => item.id === id);
  if (requested !== undefined && !workspace) notFound();
  if (!workspace) redirect("/onboarding");
  let data;
  let accessError: ApiError | undefined;
  try {
    data = await Promise.all([
      client.listWorkflows(workspace.id),
      client.listWorkflowRuns(workspace.id),
      client.listWorkflowNotifications(workspace.id),
    ]);
  } catch (error) {
    if (!(error instanceof ApiError) || ![402, 403].includes(error.status))
      throw error;
    accessError = error;
  }
  if (accessError)
    return (
      <AccessPage title="Workflow Automation">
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
  return (
    <PrivatePage
      back={{
        href: `/app/dashboard?workspace=${workspace.id}`,
        label: "Back to dashboard",
      }}
    >
      <WorkflowStudio
        workspace={workspace.id}
        name={workspace.name}
        initial={data![0]}
        initialRuns={data![1]}
        initialNotifications={data![2]}
      />
    </PrivatePage>
  );
}
