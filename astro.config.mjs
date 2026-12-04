import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";
// Local testing only. It adds nothing to the built site.
import designAssist from "./dev/design-assist.mjs";

export default defineConfig({
  // Used for canonical links, sharing tags, article data, and the sitemap.
  site: "https://cawire.com",
  // The Worker serves dist/client and lives beside it in dist/server.
  outDir: "./dist/client",
  devToolbar: { enabled: false },
  integrations: [sitemap(), designAssist()],
  vite: { plugins: [tailwindcss()] },
});
