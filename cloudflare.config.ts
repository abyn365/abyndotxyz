export default {
  worker: {
    name: "abyndotxyz",
    compatibilityDate: "2025-09-01",
    compatibilityFlags: ["nodejs_compat", "nodejs_compat_populate_process_env"],
    workersDev: false,
    domains: ["diri.pp.ua"],
    env: {
      NEXT_PUBLIC_TURNSTILE_SITE_KEY: { type: "text", value: "0x4AAAAAAGiPvBW4m4qgVudW" },
      DISCORD_ID: { type: "text", value: "877018055815868426" },
      MEDIA_PUBLIC_BASE_URL: { type: "text", value: "https://diri.pp.ua/api/media" },
      MEDIA_STORAGE_ALLOWED_ORIGINS: { type: "text", value: "" },
      SITE_URL: { type: "text", value: "https://diri.pp.ua" },
      DB: { type: "d1", name: "abyndotxyz", id: "fe53d3d1-037d-43a1-bb98-be589723a794" },
      MEDIA: { type: "r2", name: "mine" },
    },
  },
};
