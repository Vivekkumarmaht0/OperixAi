import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { api } from "../api-client";
import { AccessPage } from "../access-page";
import { formatAllowance, intervals, PlanCharge } from "../plan-card";
import { getPublicPlans } from "../public-plans";
import { checkoutPath, planId } from "../routes";
import { requireSession } from "../session";
import { supabaseServer } from "../supabase-server";
import { CheckoutProgress } from "./progress";

export default async function CheckoutPage({
  searchParams,
}: {
  searchParams: Promise<{
    plan?: string | string[];
    workspace?: string | string[];
  }>;
}) {
  const { plan, workspace: rawWorkspace } = await searchParams;
  const id = planId(plan);
  const workspaceId = planId(rawWorkspace);
  const { client, workspaces } = await requireSession(
    checkoutPath(id, workspaceId),
  );
  const workspace = workspaceId
    ? workspaces.find((item) => item.id === workspaceId)
    : (workspaces.find((item) => item.role === "owner") ?? workspaces[0]);
  if (rawWorkspace !== undefined && (!workspaceId || !workspace)) notFound();
  const [plans, status, auth] = await Promise.all([
    getPublicPlans(),
    workspace ? client.getBilling(workspace.id) : undefined,
    supabaseServer(true),
  ]);
  const email = (await auth?.auth.getUser())?.data.user?.email;
  const selected = plans?.find((item) => item.id === id);
  const available = plans?.filter((item) => item.checkout_available) ?? [];
  const enabled =
    process.env.BILLING_MODE === "razorpay_test" ||
    process.env.BILLING_MODE === "sandbox";
  const holding =
    status &&
    (status.eligible ||
      ["pending", "past_due", "provisioning", "active", "paused"].includes(
        status.state,
      ));
  const terms = holding && status?.terms ? status.terms : selected;
  const canSelect =
    enabled && workspace?.role === "owner" && available.length > 0;
  const retryPlan = available.find(
    (item) => item.id === (holding ? status?.plan_id : selected?.id),
  );
  return (
    <AccessPage
      title="Checkout"
      label="Subscriptions"
      back={{ href: "/pricing", label: "Back to pricing" }}
    >
      {!enabled && <p className="lead">Checkout is currently unavailable.</p>}
      {holding && selected && selected.id !== status?.plan_id && (
        <p role="status">
          This workspace already has a subscription or checkout. Review its
          current plan below.
        </p>
      )}
      {terms ? (
        <div className="op-checkout-summary">
          <h2>Order summary</h2>
          <dl>
            <div>
              <dt>Subscription</dt>
              <dd>{terms.name}</dd>
            </div>
            <div>
              <dt>Billing period</dt>
              <dd>{intervals[terms.interval]}</dd>
            </div>
            {workspace && workspaces.length > 1 && (
              <div>
                <dt>Business</dt>
                <dd>{workspace.name}</dd>
              </div>
            )}
            <div>
              <dt>Customer email</dt>
              <dd>{email ?? "Unavailable for this session"}</dd>
            </div>
          </dl>
          <h3>Subscription amount</h3>
          <PlanCharge plan={terms} />
          <p>
            Renews every {terms.interval}. Manage renewal or cancel at the end
            of the paid period in Billing.
          </p>
          <p>
            {formatAllowance(
              "reply_limit" in terms
                ? terms.reply_limit
                : terms.limits.ai_messages,
              terms.quota_reset_interval,
            )}
          </p>
        </div>
      ) : (
        plan !== undefined &&
        !selected && (
          <p role="status">
            The selected plan is unavailable. Check pricing for published plans.
          </p>
        )
      )}
      {!workspace ? (
        <form
          action={async () => {
            "use server";
            const account = await (await api()).ensureAccount();
            redirect(checkoutPath(id, account.id));
          }}
        >
          <button className="site-button primary">Continue to checkout</button>
        </form>
      ) : workspace.role !== "owner" && !status?.eligible ? (
        <p>Only the workspace owner can start checkout.</p>
      ) : status &&
        (status.eligible ||
          (enabled && (holding || selected?.checkout_available))) ? (
        <CheckoutProgress
          initial={status}
          workspace={workspace.id}
          email={email}
          plan={retryPlan?.id}
        />
      ) : canSelect ? (
        <form className="op-checkout-payment" method="get" action="/checkout">
          <input type="hidden" name="workspace" value={workspace.id} />
          <label>
            Choose a plan
            <select name="plan" required defaultValue="">
              <option value="" disabled>
                Select a subscription
              </option>
              {available.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} · {intervals[item.interval]}
                </option>
              ))}
            </select>
          </label>
          <button className="site-button primary">Review order</button>
        </form>
      ) : enabled ? (
        <p>There are no plans available for checkout.</p>
      ) : null}
      {enabled &&
        workspace?.role === "owner" &&
        status?.state === "expired" && (
          <p>
            <Link
              href={`/app/billing?workspace=${workspace.id}`}
              className="op-text-link"
            >
              Manage the previous subscription
            </Link>
          </p>
        )}
    </AccessPage>
  );
}
