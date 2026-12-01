# Cal Wire website handoff

This is the source for the new cawire.com. It started from private preview version 12 and was rebuilt with Astro and Tailwind CSS. For project status, decisions, and next steps, see [AGENTS.md](AGENTS.md).

## Edit and build

The site uses Astro and Tailwind CSS. It needs Node.js 22.23.4 or later.

1. Run `npm install` once.
2. Run `npm run dev` to preview changes as you make them. Quote submissions need the Worker, so they don't work in this preview.
3. Run `npm run build` to create `dist/client/` (the site) and `dist/server/index.js` (the Worker).

Where to edit:

- `src/pages/index.astro`: homepage text and sections.
- `src/data/products.json`: product descriptions, specifications, and the sizes used for mesh drawings. `src/data/catalog.ts` holds structural steel and the mesh shop patterns.
- `src/content/blog/`: blog posts in Markdown, with their photos in `images/`.
- `src/components/` and `src/layouts/`: shared parts. `Mesh.astro` draws mesh from sizes in inches.
- `src/styles/global.css`: colors, type, and shared styles.
- `src/assets/img/` holds photos, which are optimized during the build. `public/` holds logos and PDFs.
- `public/style.css` styles only the Worker's staff inbox. Keep it at that path.

Mesh sizes are measured from the center of one wire to the center of the next. Type 101 and five mesh shop patterns use photos from cawire.com. The 1 × 2 in. pattern is drawn because its photo is too small. The Type 333 image was made with ChatGPT and cropped. It's labeled as an illustration on the product page (`caption`) and the homepage card (`photoLabel`). When Cal Wire sends a photo of its own Type 333 mesh, replace the image, update `alt` and `caption`, and remove `photoLabel`.

To add a wire to a product page's "Choose your wire" section, add it to that product's `wires` list in `products.json`. The quote form lists it automatically.

### Gallery

Photos are in `src/assets/gallery/`, and `src/data/gallery.json` sets their order, description, and group (`partitions`, `lockers`, `railing`, or `custom`). The homepage shows the first six. Before adding a photo, remove its hidden data, give it a neutral file name, and check for faces, names, addresses, locks, and security equipment.

## Blog and search engines

The 163 posts came from cawire.com and keep their original addresses, titles, descriptions, and dates. A post's file name is its address, so `my-post.md` becomes `/my-post/`. Don't rename a published post without adding a redirect.

To add a post, copy an existing file and update the details at the top:

- `title`: the heading on the page.
- `seoTitle` and `description`: the text for search results.
- `date` and `updated`: dates written as `YYYY-MM-DD`.
- `image` and `imageAlt` (optional): the cover photo and its description.

The build creates the sitemap, preferred (canonical) links, sharing details, and structured data. They all use `https://cawire.com`, which is set in `astro.config.mjs`. `public/robots.txt` points search engines to the sitemap.

Links inside posts go to the closest page on this site.

### Redirects from the old site

`worker/index.mjs` permanently redirects (301) old cawire.com pages and product PDFs to the closest match here. To add one, put the old path in `redirects`, in lowercase with no slash at the end. `redirectGroups` covers old shop products, categories, and blog archives. Redirects run only in the Worker, so they don't work with `npm run dev`.

The host must send any request that doesn't match a file to the Worker. After launch, check that `/contact-us/` returns a 301, then submit `sitemap-index.xml` in Google Search Console and watch its "Not found (404)" report for addresses to add.

These old addresses have no match and return 404: the theme's demo pages (`/project/` and everything under it, `/project-page/`, `/home-page-one/`), `/coming-soon/`, and two guard shack PDFs. Old image addresses under `/wp-content/` aren't redirected.

18 AI-generated images and one photo with a stock-site file name were left out. Confirm that Cal Wire has the rights to the other photos from cawire.com before launch.

## Hosting and quote form

`dist/client/` contains the static site. `dist/server/index.js` is the Worker entry point. Set up a separate deployment for testing before making changes to production.

- The Worker expects an `ASSETS` binding for the built static files and an R2 `QUOTES` binding for submissions and optional plan uploads.
- The staff inbox at `/quote-inbox` expects a trusted authentication layer to supply `oai-authenticated-user-email` and a comma-separated `QUOTE_INBOX_READERS` allowlist. If moving off Sites, implement equivalent trusted authentication and strip any client-supplied identity header before forwarding requests. Keep the inbox private.
- Gmail notifications require `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, and `GMAIL_SENDER` in the hosting environment. Review the recipient addresses in `worker/index.mjs` before testing with real submissions.
- `.openai/hosting.json` identifies the existing private Sites project and its R2 binding. Replace its project ID when creating a separate Sites project.
- The handoff contains the five public-facing product PDFs. Hosted credentials, submitted quote records, and uploaded customer plans are excluded.
