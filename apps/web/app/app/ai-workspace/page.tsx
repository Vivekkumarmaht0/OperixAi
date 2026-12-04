import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AccessPage } from "../../access-page";
import { ApiError } from "../../api-client";
import { checkoutPath, planId } from "../../routes";
import { requireSession } from "../../session";
import { WorkspaceChat } from "./chat";

export default async function AIWorkspace({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string | string[] }>;
}) {
  const { workspace: requested } = await searchParams;
  const id = planId(requested);
  const { client, workspaces } = await requireSession(
    id ? `/app/ai-workspace?workspace=${id}` : "/app/ai-workspace",
  );
  const workspace =
    requested === undefined
      ? workspaces[0]
      : workspaces.find((item) => item.id === id);
  if (requested !== undefined && !workspace) notFound();
  if (!workspace) redirect("/onboarding");
  const conversations = await client
    .listAssistantConversations(workspace.id)
    .catch((error: unknown) => {
      if (error instanceof ApiError && [402, 403].includes(error.status))
        return error;
      throw error;
    });
  if (conversations instanceof ApiError)
    return (
      <AccessPage title="Erix">
        <p className="lead">{conversations.message}</p>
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
    <WorkspaceChat
      workspace={workspace.id}
      name={workspace.name}
      conversations={conversations}
    />
  );
}
