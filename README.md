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

Mesh sizes are measured from the center of one wire to the center of the next. Type 101 and five mesh shop patterns use photos from cawire.com. The 1 × 2 in. pattern is drawn because its photo is too small. Type 333 uses the photo John supplied. Customized gates uses two of Cal Wire's photos. Replace the video placeholder on the product page once the footage is approved.

To add a wire to a product page's "Choose your wire" section, add it to that product's `wires` list in `products.json`. The quote form lists it automatically.

### Design tool

The page at `/design/` lets a customer describe a cage or partition by typing or speaking, see it as a 3D model, and send it to Cal Wire. The static build uses built-in commands. Free-form Claude support runs on the development server. Its code is in `src/scripts/designer/`:

- `config.js`: the defaults, the size limits, and the gate types each product offers. The limits are at the top of the file. A design outside them is called a special job.
- `parse.js`: the words the tool understands. Add a word to `FILLER` to have it ignored, or to `NOT_COVERED` to have it flagged as a special job.
- `turn.js` coordinates chat replies. `quick.js` and `explore.js` handle exact measurements, named doors, camera controls and previews. More involved requests go to the development helper when available.
- `access.js` checks gate changes. Each mesh wall can have one opening. `options.js` compares footprints, and `feedback.js` describes actual changes.
- `model.js` draws the cage in Three.js. `motion.js` calculates illustrative swings and sliding travel. Cal Wire must confirm clear openings, operating room and hardware.

The designer previews heights from 7 through 20 ft. Taller requests entered in chat retain the requested height in the review and indicate the displayed height. Frame details are illustrative. Confirm post sections, stacked panels, hardware and quantities with Cal Wire before preparing a parts list.

Open **Send to Cal Wire** to inspect the distances on both sides of each gate. **Open editable copy** and **Copy layout link** reproduce the drawing as a separate guest design. These links contain geometry and product choices only. Anyone with a link can read it. Local links require the local server. Valid layouts also include this link in the quote details, alongside the written summary. An adjusted preview outside the drawing limits has no link.

To try the controls without a provider, ask “I need 150 sq ft”, choose “keep the width”, then “try the other layout”. Compare the original, keep or discard the preview, and try “add another door on the opposite wall” followed by “open both”. A preview stays out of the saved profile and quote until kept. Undo and redo cover 20 chat edits within the session. Settings and drag edits outside a preview establish a new starting point.

Run `npm test` after changing the rules. The tool shows no prices until Cal Wire confirms them. Sending a design needs the Worker, so it doesn't work in the preview.

### Run the AI demo after pulling

With the project dependencies and your own Claude API access, run `npm run dev:ai` and open [the designer](http://127.0.0.1:4173/design/). It uses your existing `ant auth login` sign-in or an Anthropic API key provided locally. Git never supplies access to someone else's credits. After a design request, look for **AI response**. Exact commands, measurements, gate controls and price inquiries can run locally and show **Design controls**. The built site uses only built-in commands.

Ordinary `npm run dev` uses built-in commands unless your ignored `.env.local` contains `DESIGN_ASSIST=on` or an `ANTHROPIC_API_KEY`. Keep credentials out of Git. Use sample designs for demos. The helper sends the request, current design, previous or original design if available, view, visible choices, layout constraints and up to ten previous chat messages to Anthropic. It includes the opening exchange and recent messages in longer chats. Stopping a reply prevents it from changing the sketch. A request that already reached the provider can still be billed.

**Budget.** Run `npm run ai:budget` to check local usage. Updated previews under one OS login share a cumulative $50 guard, across restarts and clones. It starts with the first guarded request. Each call reserves $0.50 before sending. Reported tokens replace the hold at [standard Opus 5.5 rates](https://platform.claude.com/docs/en/models/opus-5-5/overview). Unknown charges retain the hold. The preview uses built-in commands if a full hold won't fit, the ledger fails or the server reaches 50 calls. On macOS the ledger is `~/Library/Application Support/cal-wire/design-budget.sqlite`. It stores only amounts and hold status. Deleting it clears the local meter.

This is a local estimate. Earlier usage, other computers, other apps and changes to provider pricing are outside this meter. For account-wide protection use [Claude Console spend limits](https://platform.claude.com/spending/spend-limits).

### Gallery

Photos are in `src/assets/gallery/`, and `src/data/gallery.json` sets their order, alt text, visible caption, and group. The categories are Cages, Infill, Swing gates and doors, Storage lockers, Specialized cages, and Machine guarding. The homepage shows the first six. Before adding a photo, remove its hidden data, give it a neutral file name, and check for faces, names, addresses, locks, and security equipment.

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
