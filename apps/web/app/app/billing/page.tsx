import { notFound } from "next/navigation";
import Link from "next/link";
import { AccessPage } from "../../access-page";
import { cancelBilling } from "../../actions";
import { ActionForm } from "../../form";
import { checkoutPath } from "../../routes";
import { requireSession } from "../../session";

export default async function BillingPage({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string | string[] }>;
}) {
  const value = (await searchParams).workspace;
  if (Array.isArray(value)) notFound();
  const path = value
    ? `/app/billing?workspace=${encodeURIComponent(value)}`
    : "/app/billing";
  const { client, workspaces } = await requireSession(path);
  const workspace = value
    ? workspaces.find((item) => item.id === value)
    : workspaces.find((item) => item.role === "owner");
  if (value && !workspace) notFound();
  const status =
    workspace?.role === "owner"
      ? await client.getBilling(workspace.id)
      : undefined;
  const quota =
    workspace && status?.eligible
      ? await client.getQuotaUsage(workspace.id)
      : undefined;
  return (
    <AccessPage title="Billing" label="Subscriptions">
      {!workspace || !status ? (
        <p className="lead">Billing requires workspace owner access.</p>
      ) : status.mode === "disabled" ? (
        <p className="lead">
          Subscription management is currently unavailable.
        </p>
      ) : (
        <>
          <p className="lead">{status.plan_name ?? "No subscription"}</p>
          <p>Status {status.state.replaceAll("_", " ")}.</p>
          {status.terms && (
            <p>
              Billing frequency ·{" "}
              {status.terms.interval === "year"
                ? "Yearly"
                : status.terms.interval === "week"
                  ? "Weekly"
                  : "Monthly"}
            </p>
          )}
          {status.paid_through && (
            <p>
              Paid through{" "}
              <time dateTime={status.paid_through}>
                {new Intl.DateTimeFormat("en-IN", {
                  dateStyle: "medium",
                  timeZone: workspace.timezone,
                }).format(new Date(status.paid_through))}
              </time>
              .
            </p>
          )}
          {status.cancelling && (
            <p>Cancellation requested. Your paid-through date still applies.</p>
          )}
          {quota && (
            <section aria-label="Plan usage">
              <h2>Plan usage</h2>
              <p>
                {quota.active_agents.toLocaleString("en-IN")} of{" "}
                {quota.agent_limit.toLocaleString("en-IN")} active agents
              </p>
              <p>
                {quota.replies_used.toLocaleString("en-IN")} of{" "}
                {quota.reply_limit.toLocaleString("en-IN")} AI replies used this
                allowance period
              </p>
              <p>
                Allowance period ends{" "}
                <time dateTime={quota.window_end}>
                  {new Intl.DateTimeFormat("en-IN", {
                    dateStyle: "medium",
                    timeZone: workspace.timezone,
                  }).format(new Date(quota.window_end))}
                </time>
                .
              </p>
            </section>
          )}
          {status.can_cancel && (
            <details>
              <summary>Cancel subscription</summary>
              <p>Cancel renewal at the end of the current paid period.</p>
              <ActionForm
                action={cancelBilling}
                submit="Confirm cancellation"
                secondary
                afterSuccess="reload"
              >
                <input type="hidden" name="workspace" value={workspace.id} />
              </ActionForm>
            </details>
          )}
          {!status.eligible && (
            <Link
              className="op-text-link"
              href={checkoutPath(undefined, workspace.id)}
            >
              View plans and checkout
            </Link>
          )}
        </>
      )}
    </AccessPage>
  );
}
