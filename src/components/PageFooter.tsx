import React from "react";

export function PageFooter() {
  return (
    <footer
      className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 border-t pt-6 text-xs text-[var(--text-secondary)]"
      style={{ borderColor: "var(--card-border)" }}
    >
      <span>© {new Date().getFullYear()} diri.pp.ua</span>
      <span aria-hidden="true">·</span>
      <a
        href="https://github.com/abyn365/abyndotxyz"
        target="_blank"
        rel="noopener noreferrer"
        className="transition-colors hover:text-[var(--accent)]"
      >
        Source code
      </a>
    </footer>
  );
}
