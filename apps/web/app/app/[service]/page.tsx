import { notFound } from "next/navigation";
import { PaidService } from "../../access-page";
import { businessServices } from "../../routes";

export default async function BusinessServicePage({
  params,
  searchParams,
}: {
  params: Promise<{ service: string }>;
  searchParams: Promise<{ workspace?: string | string[] }>;
}) {
  const { service } = await params;
  const title = businessServices.get(service);
  if (!title) notFound();
  return (
    <PaidService
      title={title}
      path={`/app/${service}`}
      workspace={(await searchParams).workspace}
    />
  );
}
