export type UsesItem = {
  name: string;
  description: string;
  descriptionId?: string;
  url?: string;
  note?: string; // e.g. "primary", "daily"
  slug?: string; // Simple Icons CDN slug override (if name doesn't match)
};

export type UsesCategory = {
  index: string;
  name: string;
  nameId?: string;
  items: UsesItem[];
};

export const uses: UsesCategory[] = [
  {
    index: "01",
    name: "Stack",
    nameId: "Teknologi",
    items: [
      {
        name: "SvelteKit",
        description: "Svelte framework for the site and same-origin server routes.",
        descriptionId: "Kerangka kerja Svelte untuk situs dan API server di domain yang sama.",
        url: "https://svelte.dev/docs/kit",
      },
      {
        name: "TypeScript",
        description: "Typed JavaScript. Catches mistakes before they ship.",
        descriptionId: "JavaScript bertipe yang membantu menemukan kesalahan sebelum dirilis.",
        url: "https://typescriptlang.org",
      },
      {
        name: "Bun",
        description: "JavaScript runtime used to build, test, and run project scripts.",
        descriptionId: "Runtime JavaScript untuk membangun, menguji, dan menjalankan skrip proyek.",
        url: "https://bun.sh",
        note: "primary",
      },
      {
        name: "CSS",
        description: "Small, hand-written styles with no utility or animation framework.",
        descriptionId: "Gaya ringkas yang ditulis langsung tanpa framework utilitas atau animasi.",
      },
    ],
  },
  {
    index: "02",
    name: "Editor",
    nameId: "Editor",
    items: [
      {
        name: "Zed",
        description: "Fast, minimal code editor written in Rust. My daily driver.",
        descriptionId: "Editor kode yang cepat dan minimal, ditulis dengan Rust. Pilihan utama saya.",
        url: "https://zed.dev",
        note: "primary",
      },
      {
        name: "VS Code",
        description: "Microsoft's versatile editor. Fallback for extensions.",
        descriptionId: "Editor serbaguna dari Microsoft, digunakan saat membutuhkan ekstensi.",
        url: "https://code.visualstudio.com",
        slug: "visualstudiocode",
      },
    ],
  },
  {
    index: "03",
    name: "Hosting & infra",
    nameId: "Hosting & infrastruktur",
    items: [
      {
        name: "Cloudflare Workers",
        description: "Runs this site, with D1 for app data and R2 for uploaded media.",
        descriptionId: "Menjalankan situs ini. Data aplikasi disimpan di D1, sedangkan media di R2.",
        url: "https://cloudflare.com",
      },
    ],
  },
  {
    index: "04",
    name: "Services",
    nameId: "Layanan",
    items: [
      {
        name: "Lanyard",
        description: "Exposes my Discord presence as a real-time API. Powers the live status on the home page.",
        descriptionId: "Menyediakan status Discord saya melalui API real-time untuk bagian aktivitas di beranda.",
        url: "https://lanyard.rest",
      },
      {
        name: "Open-Meteo",
        description: "Free weather API with no key required. Fetched server-side.",
        descriptionId: "API cuaca gratis tanpa kunci API; permintaan dilakukan dari server.",
        url: "https://open-meteo.com",
      },
    ],
  },
  {
    index: "05",
    name: "Design",
    nameId: "Desain",
    items: [
      {
        name: "Sen",
        description: "Display font for headings. Clean, geometric sans-serif.",
        descriptionId: "Jenis huruf judul bergaya geometris tanpa kait.",
        url: "https://fonts.google.com/specimen/Sen",
        note: "display",
        slug: "googlefonts",
      },
      {
        name: "Jost",
        description: "Body font for UI text. Geometric and readable.",
        descriptionId: "Jenis huruf antarmuka bergaya geometris yang nyaman dibaca.",
        url: "https://fonts.google.com/specimen/Jost",
        note: "body",
        slug: "googlefonts",
      },
      {
        name: "System fonts",
        description: "Native system typography keeps the page quick and readable.",
        descriptionId: "Tipografi sistem membuat halaman tetap cepat dan mudah dibaca.",
      },
    ],
  },
  {
    index: "06",
    name: "Daily",
    nameId: "Sehari-hari",
    items: [
      {
        name: "Discord",
        description: "Where I spend most of my online time.",
        descriptionId: "Tempat saya menghabiskan sebagian besar waktu di internet.",
        url: "https://discord.com",
        note: "daily",
      },
    ],
  },
];
