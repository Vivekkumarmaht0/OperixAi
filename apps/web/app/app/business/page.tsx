import { notFound } from "next/navigation";
import { OnboardingWizard } from "../../onboarding/wizard";
import { planId } from "../../routes";
import { PrivatePage, requireSession } from "../../session";

export default async function BusinessProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string; saved?: string }>;
}) {
  const params = await searchParams;
  const id = planId(params.workspace);
  const { client, workspaces } = await requireSession("/app/business");
  const owner = id
    ? workspaces.find(
        (workspace) => workspace.id === id && workspace.role === "owner",
      )
    : workspaces.find((workspace) => workspace.role === "owner");
  if (!owner) notFound();
  const profile = await client.getBusinessProfile(owner.id);
  return (
    <PrivatePage>
      {params.saved === "1" && (
        <p role="status" className="op-profile-saved">
          Business profile saved.
        </p>
      )}
      <OnboardingWizard initial={profile} mode="edit" />
    </PrivatePage>
  );
}
