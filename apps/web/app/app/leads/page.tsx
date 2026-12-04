import Link from "next/link";
import { notFound } from "next/navigation";
import { AccessPage } from "../../access-page";
import { ApiError } from "../../api-client";
import { planId } from "../../routes";
import { PrivatePage, requireSession } from "../../session";
import { PageHeading } from "../../page-frame";

export default async function LeadsPage({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string }>;
}) {
  const requested = (await searchParams).workspace;
  const id = planId(requested);
  const { client, workspaces } = await requireSession("/app/leads");
  const workspace = id
    ? workspaces.find((item) => item.id === id)
    : workspaces[0];
  if (!workspace) notFound();
  let leads;
  try {
    leads = await client.listWidgetLeads(workspace.id);
  } catch (error) {
    if (error instanceof ApiError && [402, 403].includes(error.status))
      return (
        <AccessPage title="Leads">
          <p>{error.message}</p>
          <Link href="/pricing">View plans</Link>
        </AccessPage>
      );
    throw error;
  }
  return (
    <PrivatePage
      back={{
        href: `/app/dashboard?workspace=${workspace.id}`,
        label: "Back to dashboard",
      }}
    >
      <PageHeading
        label={workspace.name}
        title="Website leads"
        description="People who asked your website agent for a follow-up and consented to share their details."
      />
      {leads.length ? (
        <div className="op-lead-list">
          {leads.map((lead) => (
            <article key={lead.id} className="op-soft-panel">
              <h2>{lead.name}</h2>
              <p>
                <a href={`mailto:${lead.email}`}>{lead.email}</a>
              </p>
              {lead.requirement && <p>{lead.requirement}</p>}
              <time dateTime={lead.created_at}>
                {new Date(lead.created_at).toLocaleString()}
              </time>
            </article>
          ))}
        </div>
      ) : (
        <section className="op-soft-panel op-access-panel">
          <p>
            No website leads yet. Publish an agent and install its widget to
            start a real conversation.
          </p>
          <Link href={`/app/agents?workspace=${workspace.id}`}>
            Open Agent Studio
          </Link>
        </section>
      )}
    </PrivatePage>
  );
}
