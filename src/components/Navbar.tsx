import Link from "next/link";
import { useRouter } from "next/router";
import { useEffect, useRef, useState } from "react";
import { Menu, Rss, X } from "lucide-react";

const NAV = [
  { label: "Home", href: "/" },
  { label: "Uses", href: "/uses" },
  { label: "Blog", href: "/blog" },
  { label: "Photos", href: "/photos" },
  { label: "Music", href: "/music" },
];

export default function Navbar() {
  const router = useRouter();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [menuOpen]);

  const isActive = (href: string) => {
    const path = href.split("#")[0] || "/";
    if (href.includes("#")) return router.asPath === href;
    return router.pathname === path;
  };

  return (
    <header className="site-header sticky top-0 z-40 border-b">
      <div className="site-header-row mx-auto flex min-h-[72px] max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link
          href="/"
          className="site-brand inline-flex min-h-11 items-center gap-2"
        >
          <span className="font-display text-xl font-bold tracking-tight text-[var(--text-primary)]">
            abyn
          </span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
          {NAV.map((item) => {
            const active = isActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`site-nav-link inline-flex min-h-11 items-center px-3 text-sm transition-colors ${
                  active ? "is-active" : ""
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-1">
          <a
            href="/feed.xml"
            className="site-icon-button inline-flex h-11 w-11 items-center justify-center rounded-md"
            aria-label="RSS feed"
            title="RSS feed"
          >
            <Rss aria-hidden="true" className="h-4 w-4" />
          </a>
          <button
            ref={menuButtonRef}
            type="button"
            className="site-menu-button inline-flex min-h-11 items-center gap-2 rounded-md border px-3 text-sm md:hidden"
            aria-expanded={menuOpen}
            aria-controls={menuOpen ? "mobile-navigation" : undefined}
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? (
              <X aria-hidden="true" className="h-4 w-4" />
            ) : (
              <Menu aria-hidden="true" className="h-4 w-4" />
            )}
            <span>{menuOpen ? "Close" : "Menu"}</span>
          </button>
        </div>
      </div>

      {menuOpen && (
        <nav
          id="mobile-navigation"
          className="site-mobile-menu border-t px-4 py-2 md:hidden"
          aria-label="Main navigation"
        >
          {NAV.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isActive(item.href) ? "page" : undefined}
              className={`site-mobile-link flex min-h-11 items-center border-b last:border-b-0 ${
                isActive(item.href) ? "is-active" : ""
              }`}
              onClick={() => setMenuOpen(false)}
            >
              {item.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}
