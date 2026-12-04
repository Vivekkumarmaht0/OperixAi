import { notFound } from "next/navigation";
import { developerPreviewEnabled } from "../../developer-preview";
import { WorkspaceChat } from "../../app/ai-workspace/chat";

export const metadata = {
  title: "Developer AI Workspace preview",
  robots: { index: false, follow: false },
};

export default function DeveloperAIWorkspace() {
  if (!developerPreviewEnabled()) notFound();
  return (
    <WorkspaceChat
      workspace="00000000-0000-4000-8000-000000000001"
      name="My Business"
      conversations={[]}
      preview
    />
  );
}
