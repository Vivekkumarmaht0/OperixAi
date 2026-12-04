"use client";

import * as Tabs from "@radix-ui/react-tabs";
import Link from "next/link";
import type { PublicPlan } from "../../../../packages/contracts/client";
import { intervals, PlanCard } from "../plan-card";

const cycles = ["week", "month", "year"] as const;

export function LandingPlans({ plans }: { plans: PublicPlan[] | undefined }) {
  return (
    <Tabs.Root defaultValue="month">
      <Tabs.List
        className="op-billing-tabs"
        aria-label="Landing billing period"
      >
        {cycles.map((cycle) => (
          <Tabs.Trigger value={cycle} key={cycle}>
            {intervals[cycle]}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {cycles.map((cycle) => {
        const visible = plans?.filter((plan) => plan.interval === cycle);
        return (
          <Tabs.Content key={cycle} value={cycle} className="op-plan-panel">
            {!visible ? (
              <p role="alert">Pricing is temporarily unavailable.</p>
            ) : visible.length === 0 ? (
              <div className="op-plan-empty">
                <strong>
                  No {intervals[cycle].toLowerCase()} plans published
                </strong>
                <p>Available plans and their usage limits will appear here.</p>
              </div>
            ) : (
              <div className="op-plan-grid">
                {visible.map((plan) => (
                  <PlanCard
                    plan={plan}
                    key={plan.id}
                    monthly={plans?.find(
                      (item) =>
                        item.code === plan.code && item.interval === "month",
                    )}
                  />
                ))}
              </div>
            )}
            <Link href={`/pricing?cycle=${cycle}`} className="op-text-link">
              View pricing details <span aria-hidden="true">↗</span>
            </Link>
          </Tabs.Content>
        );
      })}
    </Tabs.Root>
  );
}
