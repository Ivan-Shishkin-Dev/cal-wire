# Cal Wire website handoff

This is the editable source for private preview version 12 (commit 6d7ba3b).

## Edit and build

The site uses Astro and Tailwind CSS. It needs Node.js 22.23.4 or later.

1. Run `npm install` once.
2. Run `npm run dev` to preview changes as you make them. Quote submissions need the Worker, so they don't work in this preview.
3. Run `npm run build` to create `dist/client/` (the site) and `dist/server/index.js` (the Worker).

Where to edit:

- `src/pages/index.astro`: homepage text and sections.
- `src/data/products.json`: product descriptions, specifications, and the sizes used for mesh drawings. `src/data/catalog.ts` holds structural steel and the mesh shop patterns.
- `src/components/` and `src/layouts/`: shared parts. `Mesh.astro` draws mesh from sizes in inches.
- `src/styles/global.css`: colors, type, and shared styles.
- `src/assets/img/` holds photos, which are optimized during the build. `public/` holds logos and PDFs.
- `public/style.css` styles only the Worker's staff inbox. Keep it at that path.

In the mesh shop, openings are drawn to scale, but weave and wire thickness are simplified. Types 101, 202, and 333 use the wire gauges from their product PDFs.

## Hosting and quote form

`dist/client/` contains the static site. `dist/server/index.js` is the Worker entry point. Set up a separate deployment for testing before making changes to production.

- The Worker expects an `ASSETS` binding for the built static files and an R2 `QUOTES` binding for submissions and optional plan uploads.
- The staff inbox at `/quote-inbox` expects a trusted authentication layer to supply `oai-authenticated-user-email` and a comma-separated `QUOTE_INBOX_READERS` allowlist. If moving off Sites, implement equivalent trusted authentication and strip any client-supplied identity header before forwarding requests. Keep the inbox private.
- Gmail notifications require `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, and `GMAIL_SENDER` in the hosting environment. Review the recipient addresses in `worker/index.mjs` before testing with real submissions.
- `.openai/hosting.json` identifies the existing private Sites project and its R2 binding. Replace its project ID when creating a separate Sites project.
- The handoff contains the five public-facing product PDFs. Hosted credentials, submitted quote records, and uploaded customer plans are excluded.
