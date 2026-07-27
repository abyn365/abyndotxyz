import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useState } from "react";
import ThemeToggle from "./ThemeToggle";
import { useLanyard } from "../hooks/useLanyard";
import { Rss } from "lucide-react";

const NAV = [
  { label: "Home", href: "/", index: "H" },
  { label: "Music", href: "/music", index: "M" },
  { label: "Uses", href: "/uses", index: "U" },
  { label: "Blog", href: "/blog", index: "B" },
  { label: "Photos", href: "/photos", index: "P" },
];

const STATUS_DOT: Record<string, string> = {
  online: "var(--status-online)",
  idle: "var(--status-idle)",
  dnd: "var(--status-dnd)",
  offline: "var(--status-offline)",
};

const STATUS_LABEL: Record<string, string> = {
  online: "online",
  idle: "idle",
  dnd: "busy",
  offline: "offline",
};

export default function Navbar() {
  const router = useRouter();
  const { presence } = useLanyard();
  const discordStatus = presence?.discord_status ?? "offline";

  const dotColor = STATUS_DOT[discordStatus];

  const [shortcutText, setShortcutText] = useState("Ctrl+K");
  useEffect(() => {
    if (typeof window !== "undefined") {
      const isMac = navigator.userAgent.toLowerCase().includes("mac");
      setShortcutText(isMac ? "⌘K" : "Ctrl+K");
    }
  }, []);

  return (
    <nav
      className="sticky top-0 z-40 w-full border-b backdrop-blur-sm"
      style={{
        background: "color-mix(in srgb, var(--bg-primary) 90%, transparent)",
        borderColor: "var(--card-border)",
      }}
    >
      <div className="mx-auto flex h-14 max-w-3xl items-center justify-between px-4 sm:px-6 lg:px-8">
        {/* Brand + status dot */}
        <Link
          href="/"
          data-cursor="Home"
          className="group inline-flex items-center gap-2 transition-opacity hover:opacity-70"
          title={dotColor ? STATUS_LABEL[discordStatus] : undefined}
        >
          <span className="font-display text-lg font-bold tracking-tight text-[var(--text-primary)]">
            abyn
          </span>
          {dotColor && (
            <span
              className="h-1.5 w-1.5 rounded-full transition-opacity"
              style={{ backgroundColor: dotColor }}
            />
          )}
        </Link>

        {/* Nav links + toggle */}
        <div className="flex items-center gap-0.5">
          {NAV.map((item) => {
            const active = router.pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                data-cursor="Go"
                className="relative inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 transition-colors duration-150 sm:px-3"
                style={{
                  color: active ? "var(--accent)" : "var(--text-secondary)",
                }}
              >
                <span className="hidden font-mono text-[9px] tabular-nums opacity-40 sm:inline">
                  {item.index}
                </span>
                <span className="relative text-xs font-medium">
                  {item.label}
                  {active && (
                    <span
                      className="absolute -bottom-1 left-0 h-0.5 w-full rounded-full"
                      style={{ background: "var(--accent)" }}
                    />
                  )}
                </span>
              </Link>
            );
          })}

          {/* Command Palette trigger badge */}
          <button
            onClick={() => window.dispatchEvent(new CustomEvent("toggle-command-palette"))}
            data-cursor="Search"
            className="hidden md:inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded border border-[var(--card-border)] bg-black/10 text-[9px] font-mono font-bold text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--accent)] transition-all cursor-pointer mr-1.5"
            title="Open Command Palette"
          >
            <span>{shortcutText}</span>
          </button>

          <a
            href="/feed.xml"
            target="_blank"
            rel="noopener noreferrer"
            data-cursor="RSS"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)] transition-colors"
            title="RSS Feed"
          >
            <Rss className="h-4 w-4" />
          </a>

          <div className="ml-1.5" data-cursor="Theme">
            <ThemeToggle inline />
          </div>
        </div>
      </div>
    </nav>
  );
}
