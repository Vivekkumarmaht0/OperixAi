import { PanelLeftClose, PanelLeftOpen } from "lucide-react";

export function SidebarToggle({
  controls,
  expanded,
  onToggle,
}: {
  controls: string;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className="db-collapse"
      aria-controls={controls}
      aria-expanded={expanded}
      aria-label={expanded ? "Collapse sidebar" : "Expand sidebar"}
      onClick={onToggle}
    >
      {expanded ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}
    </button>
  );
}
