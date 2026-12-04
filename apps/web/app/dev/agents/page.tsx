import { notFound } from "next/navigation";
import { developerPreviewEnabled } from "../../developer-preview";
import { KnowledgeBase } from "../../app/knowledge/knowledge-base";
import { Studio } from "../../app/agents/studio";
import { sampleStudio, studioOptions } from "../../app/agents/sample";

export const metadata = {
  title: "Developer Agent Studio preview",
  robots: { index: false, follow: false },
};
export default function DeveloperStudio() {
  if (!developerPreviewEnabled()) notFound();
  const initial = sampleStudio(
    "Customer support",
    "00000000-0000-4000-8000-000000000002",
  );
  const workspace = "00000000-0000-4000-8000-000000000001";
  return (
    <Studio
      preview
      workspace={workspace}
      knowledge={
        <fieldset disabled className="studio-preview-knowledge">
          <p className="studio-help">
            Sign in to scan a website or save business knowledge.
          </p>
          <KnowledgeBase
            workspace={workspace}
            role="owner"
            initial={[]}
            initialCrawls={[]}
            website=""
          />
        </fieldset>
      }
      name="My Business"
      agents={[{ id: initial.id, name: initial.config.name, active: true }]}
      options={studioOptions}
      initial={initial}
      quota={{
        active_agents: 1,
        agent_limit: 3,
        reply_limit: 2000,
        replies_used: 0,
        replies_reserved: 0,
        window_start: new Date().toISOString(),
        window_end: new Date().toISOString(),
      }}
    />
  );
}
