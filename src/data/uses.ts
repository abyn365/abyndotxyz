export type UsesItem = {
  name: string;
  description: string;
  url?: string;
  note?: string; // e.g. "primary", "daily"
  slug?: string; // Simple Icons CDN slug override (if name doesn't match)
};

export type UsesCategory = {
  index: string;
  name: string;
  items: UsesItem[];
};

export const uses: UsesCategory[] = [
  {
    index: "01",
    name: "Stack",
    items: [
      {
        name: "SvelteKit",
        description: "Svelte framework for the site and same-origin server routes.",
        url: "https://svelte.dev/docs/kit",
      },
      {
        name: "TypeScript",
        description: "Typed JavaScript. Catches mistakes before they ship.",
        url: "https://typescriptlang.org",
      },
      {
        name: "Bun",
        description: "JavaScript runtime used to build, test, and run project scripts.",
        url: "https://bun.sh",
        note: "primary",
      },
      {
        name: "CSS",
        description: "Small, hand-written styles with no utility or animation framework.",
      },
    ],
  },
  {
    index: "02",
    name: "Editor",
    items: [
      {
        name: "Zed",
        description: "Fast, minimal code editor written in Rust. My daily driver.",
        url: "https://zed.dev",
        note: "primary",
      },
      {
        name: "VS Code",
        description: "Microsoft's versatile editor. Fallback for extensions.",
        url: "https://code.visualstudio.com",
        slug: "visualstudiocode",
      },
    ],
  },
  {
    index: "03",
    name: "Hosting & infra",
    items: [
      {
        name: "Cloudflare Workers",
        description: "Runs this site, with D1 for app data and R2 for uploaded media.",
        url: "https://cloudflare.com",
      },
    ],
  },
  {
    index: "04",
    name: "Services",
    items: [
      {
        name: "Last.fm",
        description: "Provides listening history for the site's music API.",
        url: "https://last.fm",
        note: "daily",
        slug: "lastdotfm",
      },
      {
        name: "Lanyard",
        description: "Exposes my Discord presence as a real-time API. Powers the live status on the home page.",
        url: "https://lanyard.rest",
      },
      {
        name: "Open-Meteo",
        description: "Free weather API with no key required. Fetched server-side.",
        url: "https://open-meteo.com",
      },
    ],
  },
  {
    index: "05",
    name: "Design",
    items: [
      {
        name: "Sen",
        description: "Display font for headings. Clean, geometric sans-serif.",
        url: "https://fonts.google.com/specimen/Sen",
        note: "display",
        slug: "googlefonts",
      },
      {
        name: "Jost",
        description: "Body font for UI text. Geometric and readable.",
        url: "https://fonts.google.com/specimen/Jost",
        note: "body",
        slug: "googlefonts",
      },
      {
        name: "System fonts",
        description: "Native system typography keeps the page quick and readable.",
      },
    ],
  },
  {
    index: "06",
    name: "Daily",
    items: [
      {
        name: "Discord",
        description: "Where I spend most of my online time.",
        url: "https://discord.com",
        note: "daily",
      },
      {
        name: "Spotify",
        description: "Primary music streaming. Linked to Last.fm for scrobbling.",
        url: "https://spotify.com",
        note: "daily",
      },
    ],
  },
];
