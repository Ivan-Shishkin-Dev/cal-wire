import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  // The Worker serves dist/client and lives beside it in dist/server.
  outDir: "./dist/client",
  devToolbar: { enabled: false },
  vite: { plugins: [tailwindcss()] },
});
