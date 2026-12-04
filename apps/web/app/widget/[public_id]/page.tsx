import { headers } from "next/headers";
import { api } from "../../api-client";
import { planId } from "../../routes";
import { WidgetChat } from "./widget-chat";
import "./widget.css";

export default async function WidgetPage({
  params,
}: {
  params: Promise<{ public_id: string }>;
}) {
  const id = planId((await params).public_id);
  let origin: string | undefined;
  try {
    const referer = (await headers()).get("referer");
    if (referer) origin = new URL(referer).origin;
  } catch {
    /* Invalid embedding URL. */
  }
  if (!id || !origin)
    return (
      <main className="widget-error">
        <h1>Widget unavailable</h1>
        <p>Open this chat from the business website.</p>
      </main>
    );
  let session;
  try {
    session = await (
      await api({ authenticated: false })
    ).startWidgetSession(id, { origin });
  } catch {
    return (
      <main className="widget-error">
        <h1>Widget unavailable</h1>
        <p>This agent is not available for this website right now.</p>
      </main>
    );
  }
  return <WidgetChat session={session} />;
}
