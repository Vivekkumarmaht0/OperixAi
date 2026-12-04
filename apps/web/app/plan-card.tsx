import Link from "next/link";
import type { PublicPlan } from "../../../packages/contracts/client";
import { checkoutPath } from "./routes";

export const intervals = {
  week: "Weekly",
  month: "Monthly",
  year: "Yearly",
} as const;
const limits = {
  agents: "Active AI agents",
  team_members: "Team members",
  ai_messages: "AI replies",
  ai_tokens: "AI tokens per period",
  integrations: "Integrations",
  knowledge_bytes: "Knowledge storage",
} satisfies Record<keyof PublicPlan["limits"], string>;
const limitKeys = Object.keys(limits) as Array<keyof typeof limits>;
const count = new Intl.NumberFormat("en-IN");
const storage = new Intl.NumberFormat("en-IN", {
  style: "unit",
  unit: "megabyte",
  maximumFractionDigits: 1,
});

export function formatPrice(paise: number, currency: PublicPlan["currency"]) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    useGrouping: "always",
    minimumFractionDigits: paise % 100 ? 2 : 0,
  }).format(paise / 100);
}

export function formatAllowance(
  replies: number,
  interval: PublicPlan["quota_reset_interval"],
) {
  return `${count.format(replies)} AI replies per ${interval}`;
}

export function PlanCharge({
  plan,
}: {
  plan: Pick<PublicPlan, "price_minor" | "currency" | "interval">;
}) {
  return (
    <p>
      <strong>{formatPrice(plan.price_minor, plan.currency)}</strong> per{" "}
      {plan.interval}
      {plan.interval === "year" && ", billed upfront"}
    </p>
  );
}

export function PlanCard({
  plan,
  monthly,
}: {
  plan: PublicPlan;
  monthly?: PublicPlan;
}) {
  const savings =
    plan.interval === "year" && monthly
      ? monthly.price_minor * 12 - plan.price_minor
      : 0;
  return (
    <article className="card">
      <h2>{plan.name}</h2>
      <PlanCharge plan={plan} />
      {savings > 0 && (
        <p>
          Save {formatPrice(savings, plan.currency)} compared with 12 monthly
          payments.
        </p>
      )}
      <dl className="plan-limits">
        {limitKeys.map((key) => {
          const value = plan.limits[key];
          if (value === 0 && key !== "agents" && key !== "ai_messages")
            return null;
          return (
            <div key={key}>
              <dt>{limits[key]}</dt>
              <dd>
                {key === "knowledge_bytes"
                  ? value >= 1_000_000
                    ? storage.format(value / 1_000_000)
                    : `${count.format(value)} bytes`
                  : key === "ai_messages"
                    ? `${count.format(value)} per ${plan.quota_reset_interval}`
                    : count.format(value)}
              </dd>
            </div>
          );
        })}
      </dl>
      {plan.checkout_available ? (
        <Link
          href={checkoutPath(plan.id)}
          className="site-button quiet plan-action"
          aria-label={`Subscribe Now — ${plan.name}`}
        >
          Subscribe Now
        </Link>
      ) : (
        <p className="muted">Checkout unavailable</p>
      )}
    </article>
  );
}
