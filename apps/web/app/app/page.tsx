import Link from "next/link";
import { redirect } from "next/navigation";
import { PrivatePage, requireSession } from "../session";
import { dashboardPath } from "../routes";
import { PageHeading } from "../page-frame";

export default async function AccountHome() {
  const { client, workspaces } = await requireSession("/app");
  const home = await client.getAccountHome();
  if (home.paid_workspace_id) redirect(dashboardPath(home.paid_workspace_id));
  const owner = workspaces.find((item) => item.role === "owner");
  return (
    <PrivatePage back={null}>
      <PageHeading label="Your account" title="Welcome to Operix AI" />
      <section className="op-soft-panel op-access-panel">
        <p>Choose a subscription to open your business dashboard.</p>
        <Link className="site-button primary" href="/pricing">
          View plans
        </Link>
        {owner && (
          <Link
            className="site-button quiet"
            href={`/app/business?workspace=${encodeURIComponent(owner.id)}`}
          >
            Edit business details
          </Link>
        )}
      </section>
    </PrivatePage>
  );
}
