import {
  BookOpen,
  ChevronRight,
  FlaskConical,
  Plus,
  Settings2,
} from "lucide-react";

const steps = [
  [BookOpen, "Business knowledge", "Add your website, files, or FAQs."],
  [Settings2, "Agent setup", "Set its role, tone, and greeting."],
  [
    FlaskConical,
    "Test and publish",
    "Try customer questions before going live.",
  ],
] as const;

export function StudioWelcome({
  onCreate,
  onKnowledge,
  hasAgents,
  atLimit,
  busy,
}: {
  onCreate: () => void;
  onKnowledge?: () => void;
  hasAgents: boolean;
  atLimit: boolean;
  busy: boolean;
}) {
  return (
    <section className="studio-welcome" aria-labelledby="studio-welcome-title">
      <div className="studio-welcome-intro">
        <h2 id="studio-welcome-title">Create your AI assistant</h2>
        <p>
          Give your assistant the knowledge and instructions it needs to answer
          customers on your website.
        </p>
        <div className="studio-welcome-actions">
          <button
            type="button"
            className="studio-primary"
            disabled={busy || atLimit}
            onClick={onCreate}
          >
            <Plus size={17} aria-hidden /> Create an assistant
          </button>
          {onKnowledge && (
            <button
              type="button"
              className="studio-secondary"
              onClick={onKnowledge}
            >
              Business knowledge <ChevronRight size={16} aria-hidden />
            </button>
          )}
        </div>
        {atLimit && (
          <p className="studio-help">All active agent slots are in use.</p>
        )}
        {hasAgents && (
          <p className="studio-help">
            Select an agent in the sidebar to continue editing it.
          </p>
        )}
      </div>
      <div className="studio-welcome-guide">
        <h3>From draft to published</h3>
        <ol>
          {steps.map(([Icon, title, description]) => (
            <li key={title}>
              <span>
                <Icon size={18} aria-hidden />
              </span>
              <div>
                <strong>{title}</strong>
                <p>{description}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
