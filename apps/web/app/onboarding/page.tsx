import { notFound, redirect } from "next/navigation";
import { PrivatePage, requireSession } from "../session";
import { checkoutPath, dashboardPath, planId } from "../routes";
import { OnboardingWizard } from "./wizard";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ plan?: string; workspace?: string }>;
}) {
  const params = await searchParams;
  const plan = planId(params.plan);
  const requested = planId(params.workspace);
  const { client, workspaces } = await requireSession("/onboarding");
  const workspace = requested
    ? workspaces.find((item) => item.id === requested && item.role === "owner")
    : workspaces.find((item) => item.role === "owner");
  if (params.workspace && !workspace) notFound();
  const owner = workspace ?? (await client.ensureAccount());
  const [profile, billing] = await Promise.all([
    client.getBusinessProfile(owner.id),
    client.getBilling(owner.id),
  ]);
  if (billing.eligible) redirect(dashboardPath(owner.id));
  if (profile.completed_at)
    redirect(plan ? checkoutPath(plan, owner.id) : "/app");
  return (
    <PrivatePage back={null}>
      <OnboardingWizard initial={profile} plan={plan} />
    </PrivatePage>
  );
}
