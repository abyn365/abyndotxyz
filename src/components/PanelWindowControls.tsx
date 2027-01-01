import { useEffect, useState, type ReactNode } from "react";
import { Maximize2, Minimize2, Minus } from "lucide-react";

type PanelWindowControlsProps = {
  panelId: string;
  label: string;
  children: ReactNode;
  className?: string;
};

export default function PanelWindowControls({
  panelId,
  label,
  children,
  className = "",
}: PanelWindowControlsProps) {
  const [mode, setMode] = useState<"normal" | "minimized" | "maximized">("normal");

  useEffect(() => {
    const saved = sessionStorage.getItem(`panel:${panelId}`);
    if (saved === "minimized" || saved === "maximized") setMode(saved);
  }, [panelId]);

  useEffect(() => {
    sessionStorage.setItem(`panel:${panelId}`, mode);
  }, [mode, panelId]);

  const restore = () => setMode("normal");

  if (mode === "minimized") {
    return (
      <button
        type="button"
        className="panel-window-dock"
        onClick={restore}
        aria-label={`Restore ${label}`}
      >
        <span>{label}</span>
        <Maximize2 aria-hidden="true" />
      </button>
    );
  }

  return (
    <div
      className={`panel-window ${mode === "maximized" ? "panel-window--maximized" : ""} ${className}`}
    >
      <div className="panel-window-controls" role="group" aria-label={`${label} window controls`}>
        <button
          type="button"
          onClick={() => setMode("minimized")}
          aria-label={`Minimize ${label}`}
          title="Minimize"
        >
          <Minus aria-hidden="true" />
        </button>
        {mode === "normal" ? (
          <button
            type="button"
            onClick={() => setMode("maximized")}
            aria-label={`Maximize ${label}`}
            title="Maximize"
          >
            <Maximize2 aria-hidden="true" />
          </button>
        ) : (
          <button
            type="button"
            onClick={restore}
            aria-label={`Restore ${label}`}
            title="Restore"
          >
            <Minimize2 aria-hidden="true" />
          </button>
        )}
      </div>
      {children}
    </div>
  );
}
