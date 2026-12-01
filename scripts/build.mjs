import { buildCatalog } from "./catalog-pages.mjs";
import { cp, mkdir, copyFile } from "node:fs/promises";

await mkdir("dist/server", { recursive: true });
await cp("public", "dist/client", { recursive: true });
await copyFile("worker/index.mjs", "dist/server/index.js");

await buildCatalog("dist/client");
