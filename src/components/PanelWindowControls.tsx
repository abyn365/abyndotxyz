import { useState, type ReactNode } from "react";
import { Maximize2, Minimize2 } from "lucide-react";

type PanelWindowControlsProps = {
  panelId: string;
  label: string;
  children: ReactNode;
  className?: string;
  onExpandedChange?: (expanded: boolean) => void;
};

export default function PanelWindowControls({
  panelId,
  label,
  children,
  className = "",
  onExpandedChange,
}: PanelWindowControlsProps) {
  const [expanded, setExpanded] = useState(false);
  const [hasOpened, setHasOpened] = useState(false);
  const contentId = `${panelId}-content`;

  const toggleExpanded = () => {
    const nextExpanded = !expanded;
    setExpanded(nextExpanded);
    if (nextExpanded) setHasOpened(true);
    onExpandedChange?.(nextExpanded);
  };

  return (
    <div
      className={`panel-window ${expanded ? "panel-window--expanded" : "panel-window--minimized"} ${className}`}
    >
      <div className="panel-window__toolbar">
        <span className="panel-window__label">{label}</span>
        <button
          type="button"
          className="panel-window__toggle"
          onClick={toggleExpanded}
          aria-label={`${expanded ? "Minimize" : "Maximize"} ${label}`}
          aria-expanded={expanded}
          aria-controls={contentId}
          title={`${expanded ? "Minimize" : "Maximize"} ${label}`}
        >
          {expanded ? (
            <Minimize2 aria-hidden="true" />
          ) : (
            <Maximize2 aria-hidden="true" />
          )}
        </button>
      </div>
      <div id={contentId} className="panel-window__content" hidden={!expanded}>
        {hasOpened ? children : null}
      </div>
    </div>
  );
}
