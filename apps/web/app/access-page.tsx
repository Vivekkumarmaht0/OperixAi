import Link from "next/link";
import { ArrowUpRight, LockKeyhole } from "lucide-react";
import type { ReactNode } from "react";
import { requireSession, PrivatePage } from "./session";
import { PageHeading } from "./page-frame";
import { notFound } from "next/navigation";
import { checkoutPath, planId } from "./routes";

export function AccessPage({
  title,
  label = "Workspace",
  children,
  back,
}: {
  title: string;
  label?: string;
  children: ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <PrivatePage back={back}>
      <PageHeading label={label} title={title} />
      <section className="op-soft-panel op-access-panel">
        <span className="op-icon-tile">
          <LockKeyhole size={20} />
        </span>
        {children}
      </section>
    </PrivatePage>
  );
}

export async function PaidService({
  title,
  path,
  workspace: requested,
}: {
  title: string;
  path: string;
  workspace?: string | string[];
}) {
  const id = planId(requested);
  const { client, workspaces } = await requireSession(
    id ? `${path}?workspace=${id}` : path,
  );
  const workspace =
    requested === undefined
      ? workspaces[0]
      : workspaces.find((item) => item.id === id);
  if (requested !== undefined && !workspace) notFound();
  const status = workspace ? await client.getBilling(workspace.id) : undefined;
  const feature = path.split("/").at(-1) ?? "";
  return (
    <AccessPage title={title} label="Subscription access">
      <p className="lead">
        {!status?.eligible
          ? "A verified subscription is required."
          : status.features.includes(feature)
            ? "This feature is not yet available."
            : "The current plan does not include this feature."}
      </p>
      <Link
        href={
          workspace?.role === "owner"
            ? checkoutPath(undefined, workspace.id)
            : "/pricing"
        }
        className="op-text-link"
      >
        View plans and availability <ArrowUpRight size={16} />
      </Link>
    </AccessPage>
  );
}
