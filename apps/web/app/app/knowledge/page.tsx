import { notFound, redirect } from "next/navigation";
import { planId } from "../../routes";

export default async function KnowledgePage({
  searchParams,
}: {
  searchParams: Promise<{ workspace?: string | string[] }>;
}) {
  const { workspace: requested } = await searchParams;
  const id = planId(requested);
  if (requested !== undefined && !id) notFound();
  const query = new URLSearchParams({ step: "knowledge" });
  if (id) query.set("workspace", id);
  redirect(`/app/agents?${query}`);
}
