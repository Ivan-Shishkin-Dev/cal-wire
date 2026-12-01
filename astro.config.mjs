import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  // Used for canonical links, sharing tags, article data, and the sitemap.
  site: "https://cawire.com",
  // The Worker serves dist/client and lives beside it in dist/server.
  outDir: "./dist/client",
  devToolbar: { enabled: false },
  integrations: [sitemap()],
  vite: { plugins: [tailwindcss()] },
});
