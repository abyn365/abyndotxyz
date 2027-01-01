import adapterCloudflare from "@sveltejs/adapter-cloudflare";
import adapterNode from "@sveltejs/adapter-node";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vite";

export default defineConfig({
  define: {
    "process.env.BUILD_TARGET": JSON.stringify(process.env.BUILD_TARGET ?? ""),
  },
  plugins: [
    sveltekit({
      adapter:
        process.env.BUILD_TARGET === "render"
          ? adapterNode()
          : adapterCloudflare(),
      files: { assets: "public" },
    }),
  ],
});
