import React, { useEffect, useRef, useState } from "react";

export function CustomCursor() {
  const [enabled, setEnabled] = useState<boolean>(true);
  const [isVisible, setIsVisible] = useState<boolean>(false);
  const [isHovered, setIsHovered] = useState<boolean>(false);
  const [isClicking, setIsClicking] = useState<boolean>(false);
  const [cursorText, setCursorText] = useState<string>("");

  const dotRef = useRef<HTMLDivElement>(null);
  const ringRef = useRef<HTMLDivElement>(null);

  // Position tracking with refs for high-frequency RAF performance without re-render cascades
  const pos = useRef({
    dotX: -100,
    dotY: -100,
    ringX: -100,
    ringY: -100,
    targetX: -100,
    targetY: -100,
    magX: 0,
    magY: 0,
    targetMagX: 0,
    targetMagY: 0,
    initialized: false,
  });

  const magneticElRef = useRef<HTMLElement | null>(null);
  const animFrameId = useRef<number | null>(null);

  useEffect(() => {
    // Check local storage preference
    const stored = localStorage.getItem("custom_cursor_enabled");
    if (stored !== null) {
      setEnabled(stored === "true");
    }

    // Check if touch device
    const isTouch = window.matchMedia("(pointer: coarse)").matches;
    if (isTouch) {
      setEnabled(false);
    }

    const handleToggleEvent = (e: CustomEvent<{ enabled?: boolean }>) => {
      setEnabled((prev) => {
        const next = e.detail?.enabled !== undefined ? e.detail.enabled : !prev;
        localStorage.setItem("custom_cursor_enabled", String(next));
        return next;
      });
    };

    window.addEventListener("toggle-custom-cursor" as any, handleToggleEvent);
    return () => {
      window.removeEventListener("toggle-custom-cursor" as any, handleToggleEvent);
    };
  }, []);

  // Update body class for hiding default cursor when active
  useEffect(() => {
    if (enabled && isVisible) {
      document.documentElement.classList.add("custom-cursor-active");
    } else {
      document.documentElement.classList.remove("custom-cursor-active");
    }

    return () => {
      document.documentElement.classList.remove("custom-cursor-active");
    };
  }, [enabled, isVisible]);

  useEffect(() => {
    if (!enabled) return;

    const onMouseMove = (e: MouseEvent) => {
      if (!pos.current.initialized) {
        pos.current.dotX = e.clientX;
        pos.current.dotY = e.clientY;
        pos.current.ringX = e.clientX;
        pos.current.ringY = e.clientY;
        pos.current.initialized = true;
      }
      pos.current.targetX = e.clientX;
      pos.current.targetY = e.clientY;
      if (!isVisible) setIsVisible(true);

      // Continuous magnetic offset calculation on mouse move
      if (magneticElRef.current) {
        const rect = magneticElRef.current.getBoundingClientRect();
        const centerX = rect.left + rect.width / 2;
        const centerY = rect.top + rect.height / 2;
        pos.current.targetMagX = (e.clientX - centerX) * 0.2;
        pos.current.targetMagY = (e.clientY - centerY) * 0.2;
      } else {
        pos.current.targetMagX = 0;
        pos.current.targetMagY = 0;
      }
    };

    const onMouseDown = () => setIsClicking(true);
    const onMouseUp = () => setIsClicking(false);
    const onMouseLeave = () => setIsVisible(false);
    const onMouseEnter = () => setIsVisible(true);

    const onMouseOver = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      const interactiveEl = target.closest(
        "a, button, [role='button'], input, textarea, select, [data-cursor], .interactive"
      ) as HTMLElement | null;

      if (interactiveEl) {
        setIsHovered(true);

        const customText =
          interactiveEl.getAttribute("data-cursor") ||
          interactiveEl.getAttribute("data-cursor-text");

        setCursorText(customText || "");

        // Magnetic check
        if (interactiveEl.hasAttribute("data-cursor-magnetic")) {
          magneticElRef.current = interactiveEl;
        } else {
          magneticElRef.current = null;
        }
      } else {
        setIsHovered(false);
        setCursorText("");
        magneticElRef.current = null;
      }
    };

    window.addEventListener("mousemove", onMouseMove, { passive: true });
    window.addEventListener("mousedown", onMouseDown, { passive: true });
    window.addEventListener("mouseup", onMouseUp, { passive: true });
    document.addEventListener("mouseleave", onMouseLeave);
    document.addEventListener("mouseenter", onMouseEnter);
    window.addEventListener("mouseover", onMouseOver, { passive: true });

    // RAF Loop for 60+ FPS smooth lerp physics with ZERO frame skipping
    const render = () => {
      // Lerp magnetic offsets smoothly
      pos.current.magX += (pos.current.targetMagX - pos.current.magX) * 0.15;
      pos.current.magY += (pos.current.targetMagY - pos.current.magY) * 0.15;

      const { targetX, targetY, magX, magY } = pos.current;

      // Lerp ring with magnetic offset
      pos.current.ringX += (targetX + magX - pos.current.ringX) * 0.22;
      pos.current.ringY += (targetY + magY - pos.current.ringY) * 0.22;

      // Direct position for hollow pointer ring
      pos.current.dotX += (targetX - pos.current.dotX) * 0.7;
      pos.current.dotY += (targetY - pos.current.dotY) * 0.7;

      if (dotRef.current) {
        dotRef.current.style.transform = `translate3d(${pos.current.dotX}px, ${pos.current.dotY}px, 0px) translate(-50%, -50%)`;
      }

      if (ringRef.current) {
        ringRef.current.style.transform = `translate3d(${pos.current.ringX}px, ${pos.current.ringY}px, 0px) translate(-50%, -50%)`;
      }

      animFrameId.current = requestAnimationFrame(render);
    };

    animFrameId.current = requestAnimationFrame(render);

    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mouseup", onMouseUp);
      document.removeEventListener("mouseleave", onMouseLeave);
      document.removeEventListener("mouseenter", onMouseEnter);
      window.removeEventListener("mouseover", onMouseOver);
      if (animFrameId.current) cancelAnimationFrame(animFrameId.current);
    };
  }, [enabled, isVisible]);

  if (!enabled) return null;

  const showRing = isHovered || !!cursorText;

  return (
    <div
      aria-hidden="true"
      className={`fixed inset-0 pointer-events-none z-[9999] transition-opacity duration-200 ${
        isVisible ? "opacity-100" : "opacity-0"
      }`}
    >
      {/* High-Contrast Hollow Precision Pointer */}
      <div
        ref={dotRef}
        className={`fixed top-0 left-0 rounded-full transition-all duration-150 ease-out pointer-events-none bg-transparent border-2 border-black dark:border-white ring-1 ring-white/60 dark:ring-black/60 ${
          isClicking
            ? "w-2.5 h-2.5 scale-75 bg-black dark:bg-white shadow-sm"
            : isHovered
            ? "w-2 h-2 bg-black dark:bg-white border-transparent"
            : "w-3.5 h-3.5 shadow-[0_0_10px_rgba(0,0,0,0.3)] dark:shadow-[0_0_10px_rgba(255,255,255,0.4)]"
        }`}
        style={{ willChange: "transform" }}
      />

      {/* Trailing Outer Interactive Highlight Ring / Theme-Matched Badge */}
      <div
        ref={ringRef}
        className={`fixed top-0 left-0 rounded-full flex items-center justify-center pointer-events-none border transition-all duration-200 ease-out ${
          showRing ? "opacity-100 scale-100" : "opacity-0 scale-50"
        } ${
          cursorText
            ? "px-2.5 py-0.5 min-w-[2.2rem] h-6 bg-[var(--card-bg)] text-[var(--text-primary)] border-[var(--card-border)] backdrop-blur-md shadow-lg shadow-black/10 dark:shadow-black/50"
            : isClicking
            ? "w-5 h-5 border-[var(--accent)]/80 bg-[var(--accent-glow)] scale-90"
            : "w-7 h-7 border border-[var(--accent)]/60 bg-[var(--accent-glow)] backdrop-blur-[2px] shadow-[0_0_12px_var(--accent-glow)]"
        }`}
        style={{ willChange: "transform" }}
      >
        {cursorText && (
          <span className="text-[9px] font-bold tracking-widest uppercase whitespace-nowrap px-0.5 select-none font-mono">
            {cursorText}
          </span>
        )}
      </div>
    </div>
  );
}

export function toggleCustomCursor(enabled?: boolean) {
  window.dispatchEvent(
    new CustomEvent("toggle-custom-cursor", { detail: { enabled } })
  );
}
