import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { getPublicPlans } from "../public-plans";
import { intervals, PlanCard } from "../plan-card";
import { PublicPage } from "../site-chrome";
import { PageHeading } from "../page-frame";

export const metadata: Metadata = { title: "Pricing" };

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<{ cycle?: string | string[] }>;
}) {
  const { cycle } = await searchParams;
  const plans = await getPublicPlans();
  const selected =
    cycle === "week" || cycle === "month" || cycle === "year" ? cycle : "month";
  const catalog = plans ?? [];
  const visible = catalog.filter((plan) => plan.interval === selected);

  return (
    <PublicPage>
      <main id="main" className="op-wrap op-interior">
        <PageHeading
          label="Subscriptions"
          title="Pricing"
          description="Prices are per business workspace. Yearly plans are paid upfront and include a fresh reply allowance each month."
        />
        <section
          className="op-public-section op-pricing-body"
          aria-label="Published plans"
        >
          {!plans ? (
            <p className="op-soft-panel" role="alert">
              Pricing is temporarily unavailable. Refresh to try again.
            </p>
          ) : !catalog.length ? (
            <div className="op-soft-panel op-pricing-empty">
              <span className="op-icon-tile">
                <CalendarDays size={20} />
              </span>
              <h2>Subscriptions are currently unavailable.</h2>
              <p>Published plans will appear here when they’re available.</p>
              <Link className="op-text-link" href="/#product-demo">
                Explore the product demo
              </Link>
            </div>
          ) : (
            <>
              {!catalog.some((plan) => plan.checkout_available) && (
                <p>Checkout is currently unavailable.</p>
              )}
              <nav className="op-cycle-nav" aria-label="Billing period">
                {Object.entries(intervals).map(([interval, label]) => (
                  <Link
                    key={interval}
                    href={`/pricing?cycle=${interval}`}
                    aria-current={selected === interval ? "page" : undefined}
                  >
                    {label}
                  </Link>
                ))}
              </nav>
              {visible.length ? (
                <div
                  className="op-catalog-grid"
                  aria-label={`${intervals[selected]} plans`}
                >
                  {visible.map((plan) => (
                    <PlanCard
                      key={plan.id}
                      plan={plan}
                      monthly={catalog.find(
                        (candidate) =>
                          candidate.code === plan.code &&
                          candidate.interval === "month",
                      )}
                    />
                  ))}
                </div>
              ) : (
                <p className="op-soft-panel">
                  No {intervals[selected].toLowerCase()} plans are published.
                </p>
              )}
            </>
          )}
        </section>
      </main>
    </PublicPage>
  );
}
