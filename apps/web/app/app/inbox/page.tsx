import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { AccessPage } from "../../access-page";
import { ApiError } from "../../api-client";
import { checkoutPath, planId } from "../../routes";
import { PrivatePage, requireSession } from "../../session";
import { Inbox } from "./inbox";

export default async function InboxPage({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string | string[] }>;
}) {
  const requested = (await searchParams).workspace;
  const id = planId(requested);
  const { client, workspaces } = await requireSession(
    id ? `/app/inbox?workspace=${id}` : "/app/inbox",
  );
  const workspace =
    requested === undefined
      ? workspaces[0]
      : workspaces.find((item) => item.id === id);
  if (requested !== undefined && !workspace) notFound();
  if (!workspace) redirect("/app");
  let threads;
  let members;
  let accessError: ApiError | undefined;
  try {
    [threads, members] = await Promise.all([
      client.listInboxThreads(workspace.id),
      workspace.role === "owner"
        ? client.listMembers(workspace.id)
        : Promise.resolve([]),
    ]);
  } catch (error) {
    if (!(error instanceof ApiError) || ![402, 403].includes(error.status))
      throw error;
    accessError = error;
  }
  if (accessError) {
    return (
      <AccessPage title="Unified Inbox">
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
      <Inbox
        workspace={workspace.id}
        name={workspace.name}
        role={workspace.role}
        initial={threads!}
        members={members!}
      />
    </PrivatePage>
  );
}
