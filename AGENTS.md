# Cal Wire project guide for AI assistants

Last updated: December 15, 2026

Read this before making changes. It covers how the site works, what's been decided, and what's left. [README.md](README.md) has more on editing content, redirects, and hosting. When something gets decided or finished, update this file in the same commit.

## The project

This is the new website for California Wire Products (Cal Wire) in Corona, California. It will replace the old site at cawire.com. Cal Wire makes wire mesh partitions, security cages, storage lockers, railing infill panels, and machine guarding. The site's main job is to help customers find a product and ask for a quote.

**Status:** the site builds and works locally. **This version isn't deployed.** Pushing to GitHub doesn't publish it, because this repo has no deployment workflow. What's left is mostly answers and photos from Cal Wire, plus hosting setup.

**People**

- **Ivan** runs the project and makes the decisions.
- **Ali** is joining the project.
- **JJ, Darren, and Kenny** are the contacts for product questions and photos. Don't contact them yourself. Give your user the question to send.

## Get started

You need Node.js 22.23.4 or later. The repo is private, so accept the GitHub invite first.

```bash
git clone https://github.com/Ivan-Shishkin-Dev/cal-wire.git
cd cal-wire
npm ci
npm run dev -- --port 4173 --host 127.0.0.1
```

Open http://127.0.0.1:4173. The dev server may keep running in the background. Check it with `npx astro dev status` and stop it with `npx astro dev stop`.

`npm run build` creates the site in `dist/client/` and copies the Worker to `dist/server/index.js`. It currently builds **178 pages**: 163 blog posts, 8 product pages, and 7 others (home, blog, gallery, shop, design tool, structural steel, and 404). Don't edit or commit `dist/`.

The quote form, staff inbox, and redirects need the Worker, so **they don't work in the dev server**. That's expected.

## How it works

- **Site:** Astro 7 builds static pages, styled with Tailwind CSS 4. It uses the Archivo font and small plain scripts, with no React or other UI framework. Ivan chose Astro and Tailwind, so don't switch frameworks.
- **Worker:** `worker/index.mjs` handles quotes, the staff inbox, old-site redirects, and the 404 status. It has no packages to install.
- **Site address:** `https://cawire.com`, set in `astro.config.mjs`. Search engine links, sharing details, and the sitemap all use it.

| To change | Edit |
| --- | --- |
| Homepage, finishes, downloads, quote form fields | `src/pages/index.astro` |
| Product text, specs, photos, wire choices | `src/data/products.json` |
| Product data types, structural steel, mesh shop patterns | `src/data/catalog.ts` |
| Homepage product cards | `src/components/ProductCard.astro` |
| Product page layout | `src/components/ProductPage.astro` |
| "Choose your wire" section | `src/components/WirePicker.astro` |
| Mesh drawings and size markings on photos | `src/components/Mesh.astro` and `MeshPhoto.astro` |
| Gallery order, descriptions, groups | `src/data/gallery.json` |
| Gallery photos | `src/assets/gallery/` |
| Other photos | `src/assets/img/` |
| Menu, footer, and shared page details | `src/layouts/Base.astro` |
| Colors, type, shared styles | `src/styles/global.css` |
| Product filters and quote form behavior | `src/scripts/home.js` |
| Blog posts and their photos | `src/content/blog/` |
| Product PDFs | `public/docs/` |
| Redirects, quote handling, email recipients | `worker/index.mjs` |
| Design tool page | `src/pages/design.astro` |
| Design tool size limits, gate types, defaults, summary wording | `src/scripts/designer/config.js` |
| Design tool word rules | `src/scripts/designer/parse.js` |
| Design tool 3D model | `src/scripts/designer/model.js` |
| Design tool saved chats (profiles) | `src/scripts/designer/profiles.js` |
| Claude chat for the design tool (dev server only) | `dev/design-assist.mjs` and `src/scripts/designer/assist.js` |

### Products

| Address | Product |
| --- | --- |
| `/products/type-101/` | Woven wire partitions. Wire choices: square, then diamond. |
| `/products/type-202/` | Welded wire partitions: 10-gauge wire, 2-inch square openings. |
| `/products/type-333/` | Heavy-duty woven partitions: 6-gauge wire, 2-inch diamond openings. |
| `/products/stor-n-lock/` | Welded wire storage lockers. |
| `/products/ta-50/` | Military storage lockers. Keep this address, because redirects use it. |
| `/products/customized-gates/` | Customized gates — slide and swing. Photos are available and video is pending. |
| `/products/mesh-infill/` | Architectural railing infill. |
| `/products/guarding/` | Machine guarding and custom fabrication. |

Structural steel (`/structural-steel/`) is in `catalog.ts`. Mesh sheets are at `/shop/`, which sends customers to the quote form and has no online checkout.

### Quote requests

1. The form sends the request to `/api/quotes`. Customers can attach a PDF, JPG, or PNG of up to 5 MB.
2. The Worker checks it and saves it, along with any attachment, in R2 storage (`QUOTES`).
3. If Gmail is set up, the Worker emails the request to info@cawire.com and jj@cawire.com. If not, the request is still saved.
4. Approved staff can read requests at `/quote-inbox`.

Links such as `/?product=type-101-square#quote` select a product in the form. A wire's value is the product's `slug`, a hyphen, and the wire's `id`. The Worker limits product names to 150 characters. If you change the form's fields, check `home.js` and the Worker too.

**Security:** the inbox trusts the `oai-authenticated-user-email` header and checks it against `QUOTE_INBOX_READERS`. The host must handle sign-in, remove any copy of that header sent by a visitor, and only then add its own. Without this, anyone could pretend to be staff and read customer requests. Never make the inbox public.

## Decisions to keep

Ask your user before changing any of these. They come from Ivan or the client walkthroughs unless noted.

**Products and wording**

- Measure mesh **center to center** of the wires.
- Type 101 offers square and diamond weave. Diamond rarely sells now, so square comes first. No square size is listed because it isn't confirmed.
- Welded wire is a separate product (Type 202) and comes in one type. Don't add it to the Type 101 choices.
- Type 333 needs to look heavier than the other mesh. Its layout drawing was removed because it wasn't useful. Its gate options come from its PDF.
- Say "cage, partition, lockers or railing infill panels", "military storage lockers", and "machine guarding". "Architectural" is fine.
- Don't bring back the mesh opening section or "Find a system for your space" (Applications).
- Keep the PDF drawings, quote form and its dropdown, quote email, and map.
- Keep galvanized and powder-coated finishes easy to find. JJ still needs to check the wording.

**Design**

- Keep the current look: navy, amber, cool grays, and the Archivo font. Reuse the styles and components already here, such as `.wrap`, `.panel`, `.panel-action`, `.btn`, `.link`, and `SectionHeader`.
- Align everything to the shared grid (halves or thirds). Group related text. Avoid floating text, half-empty boxes, and uneven card rows.
- The site shouldn't look AI-generated. Don't add purple gradients, glows, emoji labels, or decoration that has no purpose.
- Clicking a product card opens its page, but its PDF and pricing links must still work on their own.
- Product cards with two relevant images show two swipeable previews followed by a See gallery slide that opens the matching filter. Type 101 uses `cardLeadPhoto` for its diamond-weave close-up, followed by the product's main photo.
- Keep the mouse on the 404 page. Ivan asked for a cute one.
- Ivan asked for the [unslop](https://github.com/heydamir/unslop) skill to be used for design work. Its scripts haven't been reviewed, so read them before running any. Its light "Polish mode" was used to keep the existing design.

**Design tool (`/design/`)**

- **Claude leads the chat, with guardrails.** Ivan first chose fixed rules with no AI, then on December 4, 2026 asked for the opposite: a free-flowing chat that only says "special job" for things that are really hard. Claude reads free-form messages and proposes changes. Simple edits can run locally. The app calculates gate positions and writes confirmations from the drawing (`dev/design-assist.mjs`). Ivan then asked for it to be smarter and to "consider all possibilities", so the prompt tells it to work out what the customer is trying to do, weigh other readings of a message, and check every setting a change touches. It runs Claude Opus 5.5 at medium effort.
- **Guardrails:** Claude answers in a fixed shape, and `readAnswer` in `assist.js` drops any field or value outside the allowed set and any gate the system doesn't offer. The reply is shown as plain text, cut to 500 characters, and filtered for pricing and timing language. The prompt forbids prices, lead times, product claims beyond the listed facts, and anything off the topic of the cage. The helper receives the message, current settings, layout constraints, view, visible choices and gate data, and up to 10 prior messages including the opening exchange. Saved profile names and contact fields stay out of the request. Use synthetic examples because anything typed into chat can be sent. The helper stops after 50 calls per run. The $50 local guard covers cumulative Cal Wire AI usage. Ask before spending beyond the tests the user authorized. Keep the persistent reservation check in `dev/design-budget.mjs` and check `npm run ai:budget` before paid tests. Never clear the ledger or raise the limit without permission. See README for scope and rates.
- **Special jobs are now rare:** a different product (lockers, railing infill, machine guards), more than one cage, multiple gates needing clearance review, a shape that isn't a rectangle, a second level, a gate type the system's PDF doesn't list, or a size outside what the tool draws.
- **Claude runs only in the local dev server.** Use `npm run dev:ai` with an existing local sign-in on a fresh checkout. Ordinary dev also enables it when `.env.local` has `DESIGN_ASSIST=on` (using his `ant auth login` sign-in) or an `ANTHROPIC_API_KEY`. Git ignores that file. The built site has no trace of it: after a build, search `dist/` for `design-assist`, `Claude` and `anthropic` and expect nothing. Until Claude is hosted, the built site reads messages with the fixed rules in `parse.js`, which are also the fallback when Claude can't be reached. Don't delete them.
- **Putting Claude on the live site is not done.** It needs a host that keeps the key private, visitor limits, a privacy notice and Ivan's go-ahead on cost. Don't call the tool "AI" on the site unless Ivan asks.
- The page is full screen: a chat on the left and the 3D model filling the rest, with no site menu or footer (`bare` on `Base.astro`). Ivan asked for this and wants it kept simple. A Back button returns to the page the customer came from, or to the homepage. On phones the model is on top and the chat below.
- When the provider is unavailable, short replies come from conversation.js and replyLines in state.js. Ask for clarification before treating unfamiliar words as a custom job.
- Ivan removed the summary and buttons from under the model. Settings shares the editing pane with chat and keeps the 3D view interactive. Send to Cal Wire opens a dialog. The send pop-up shows the summary and the special-job notice, where a reason that came from words has a Remove link that also removes its chat messages.
- Each mesh wall can have one independent gate. The original fields describe gate 1, and optional extraGates keeps the others. access.js resolves add, edit and remove operations, including the active selection, mirrored openings, camera context and the scale figure. Multiple gates can be drawn and included in the quote. Cal Wire still confirms their layout and clearances. Each gate can be slid along its wall: drag it in the model, or use the "Gate position" slider in Settings. Ivan asked for this. `gateOffset` is feet from the middle of the wall, and the summary gives the gap to the nearer corner, seen from outside.
- Pointing at the gate with a mouse, or tapping it on a phone, lights it up in amber and shows arrows for the directions it can still slide. An arrow goes away when the gate reaches that end of the wall. Ivan asked for this. The highlight is left out of the picture sent to Cal Wire.
- **Tutorial, saved chats and reset.** Ivan asked for all three on December 4, 2026. The first visit opens Guided setup alongside the live model. Customers can also type or dictate a request there to go straight to chat. Customers choose a layout, set dimensions, position a gate and review the design before entering chat. The guide keeps a separate draft until they finish. Skipping leaves the original intact. The Guided setup button ("?" on phones) reopens it. Saved profiles resume directly. See DesignGuide.astro, guide.js and designer.css. A name the customer enters is a profile: its chat and design are saved in that browser's local storage (key `calwire-designer`) and come back when the same name is entered there. Nothing is saved on a server, there is no password, and without a name nothing is saved. "Reset" above the chat asks "Start over?" before it clears the chat and the design. Keep that confirmation.
- The person beside the cage is a 3D figure with its height on a label. Ivan asked for 6 ft by default and for it to be adjustable ("Person for scale" in Settings, 4 to 7 ft). It's for scale only and isn't sent to Cal Wire.
- The footprint and wall run in conversation.js are calculated geometry. The run includes the gate and excludes building walls. They are not a material takeoff. GatePosition.astro and placement.js share a slider with one-inch keyboard steps across the guide and Settings. The top, front and 3D cameras use parallel projection.
- Pure price and gate-option questions use local facts. The dev chat shows whether the provider replied or built-in commands took over. The helper distinguishes questions, direct edits and previews. It receives the baseline or previous design for follow-ups. explore.js compares actual geometry and checks nominal opening widths. What-if previews stay out of saved profiles and quotes until kept. Session history holds 20 chat edits, with a kept preview counting as one. Manual changes outside a preview clear that history. turn.js coordinates readings. quick.js and options.js handle exact commands and geometry-based suggestions. feedback.js summarizes changes. motion.js controls illustrative opening and closing only. The static build uses these modules plus conversation.js with parse.js. Real provider support is still development-only.
- It shows no prices. Add them only after Cal Wire confirms a price list and says how it prices.
- Gate types per system come from each product's PDF. The size limits in `config.js` are placeholders that only decide when a design becomes a special job.
- The model is a concept drawing. Post spacing, gate height, and mesh size are for looks only. The December 15 walkthrough extended preview heights through 20 ft. The 8 ft and 15 ft post sections in frame.js are visual examples only. Avoid inferring any engineering rule between them. The illustrated mid-rail stops at openings unless it is above the gate. Fixed steel is instanced by wall.
- Valid drawings include a geometry-only /design/#cw1/ link in quote details and wall measurements in review. Keep old links readable. Open links as a guest, never on top of a saved profile. Use the actual requested sizes in the written request when a concept exceeds the preview range. Do not issue a parts list from the renderer.
- A design is sent through `/api/quotes`, like the quote form. Staff can tell it apart by "Sent from the design tool." at the start of the details.
- The design and build plan are in `docs/superpowers/`.

**Blog and search engines**

- Keep blog post addresses, titles, descriptions, and dates. If an address must change, add a redirect.
- Don't remove old-site redirects. Check both the old address and where it leads.

## Photos

- **Use Cal Wire's own photos when possible.** Don't use competitors' photos. For stock photos, check the license and record the source in the README. Don't present stock photos as Cal Wire's work.
- **Before adding a photo:** remove its metadata and give it a neutral file name. Check at full size for faces, children, license plates, ID badges, signs, names, addresses, timestamps, locks, and security equipment. Blur or crop anything private so it can't be read. Leave out photos that may show children.
- **Sensitive places:** Ivan approved the sensitive photos already in the gallery. Ask before adding more, and don't name customers or secure sites in file names, descriptions, or captions.
- **Removed photos:** don't restore `facility.jpg` or `facility-cages.jpg`. They're the same photo, and the client doubts it's Cal Wire's work. Ivan also asked to remove `crane-lift.jpg`. All three are still in Git history, so **don't make this repo public**.
- **AI upscaling:** it's fine only if the result doesn't look AI-generated and the mesh doesn't change. Check the weave up close.
- **Type 333 image:** JJ flagged the old illustration as inaccurate. The product now uses `type-333-woven-wire.jpg`, the photo John identified as Type 333.
- **Gallery:** the six filters are Cages, Infill, Swing gates and doors, Lockers, Specialized products, and Machine guarding. The Lockers filter is separate from Cages. The Stor-N-Lock page shows single-tier bike lockers and two-tier storage lockers in its own photo gallery. Specialized products includes louver panels, Backrack panels, and specialized cages. Photo order and captions are in `gallery.json`, and the homepage shows the first six. The finishes section uses `rooftop-screen-1.jpg`, `yellow-enclosures.jpg`, and `blue-frame-enclosures.jpg` by name. Update `index.astro` if any of those files change names.

## Before you commit

1. Run `git pull --ff-only` before you start. If it fails, sort out the differences with your user. Don't overwrite their work. The designer is now on `main`.
2. Make small, focused changes. Don't change product facts, sizes, or claims unless Cal Wire confirms them or they're in its PDFs.
3. Run `npm test` and `npm run build`, then fix any errors. If the page count isn't 178, make sure you meant to change it.
4. Check changed pages on desktop and at 375 px wide. Look for sideways scrolling, missing images, poor alignment, and console errors. If you change the product filters, wire choices, gallery, or quote links, test them too.
5. Review `git diff`. Commit and push only when your user asks. Don't force-push or rewrite shared history.

`npm test` covers only the design tool's rules (`tests/designer/`): sizes, word rules, special jobs, saved chats, and the request sent to Cal Wire. Nothing else has automated tests. Before the last website changes were pushed, separate scripts checked 7,247 internal links and files, the old-site redirects, and a test quote using fake storage. They found 0 problems. After that, only the line endings in `home.js` changed, and the site built again without errors. **Those scripts and the list of old addresses aren't in this repo**, so don't say you ran those checks. If you change links, redirects, or the Worker, test them separately. Never use real customer details or send test emails to Cal Wire.

### Common problems

- **Line endings:** `worker/index.mjs`, `src/scripts/home.js`, and `.openai/hosting.json` use CRLF. Some editors and scripts change this without warning, which makes the whole file show up in the diff. Check with `git ls-files --eol`.
- **Old image still showing:** the dev server tells browsers to keep images for a year. If you replace an image but keep its name and size, do a hard refresh (Cmd+Shift+R on a Mac or Ctrl+Shift+R on Windows). In the built site, changed images get new file names.
- **Missing photo error:** file names in the data must match exactly. `src/assets/img/` accepts `.jpg` and `.webp`, but the gallery accepts only `.jpg`.
- **`public/style.css`:** this styles only the staff inbox. Use `src/styles/global.css` for the website.
- **Private information:** never commit passwords, API keys, customer requests, or uploaded plans. Don't read or copy live customer data unless your user asks.

## What's left

Don't guess the answers to these questions. Update this list as they're answered.

### Waiting on Cal Wire

**JJ**

- [ ] Is the removed data center photo theirs?
- [ ] Does the main Type 101 photo really show Type 101?
- [ ] Which square-weave sizes are sold for Type 101? Its PDF shows only diamond.
- [ ] Are the blue cages powder coated, and is the finishes wording right?

**Darren or JJ**

- [ ] Supply a historical Type 101 installation photo, a better military locker photo, and another window-infill photo.
- [ ] Supply a Type 202 close-up showing 10-gauge welded wire with 2-inch square openings.

**Kenny**

- [ ] Send the slide and swing gate footage for the new product page.
- [ ] Send the 30-foot-high infill photo mentioned in John's second review.
- [ ] Send the photo of the structure holding rocks, which is about 20 feet tall. It's probably meant to replace `base-sign.jpg` (photo 26), but confirm that before replacing anything.

**Not assigned**

- [ ] Design tool: what are the smallest and largest width, depth, and gate width Cal Wire builds without a special quote? Kenny to confirm height, post and panel schedules by system, mid-rail elevations, gate hardware, and parts lists against worked examples. The 20 ft preview limit is not a product limit.
- [ ] Design tool: does Type 101 come with double swing gates? Do Type 202 and 333 come with double sliding gates? Their PDFs don't list them, so the tool treats them as special jobs.
- [ ] Design tool: send a confirmed price list and say how Cal Wire prices (per foot, per panel, or per job), so the tool can show prices.
- [ ] Is the 1 × 2 in. mesh woven or welded? The shop calls it woven, but the drawing shows straight wires, like the old photo.
- [ ] Which photos are right for 1 × 1 in. basket weave and 2 × 2 in. open weave? The old site used the same photo for both.
- [ ] Do both Type 202 photos show Type 202?
- [ ] What are the mesh panels in `garage-opening-1.jpg` used for? The gallery lists them under railing.
- [ ] Is "Keeping America Secure Since 1948" correct?
- [ ] Does Cal Wire still need the two guard shack PDFs? Their old addresses return a 404.
- [ ] Does Cal Wire have the rights to the photos from cawire.com?
- [ ] Is the safety advice in the blog accurate?
- [ ] Are `jai-alai.jpg` and `base-sign.jpg` okay for launch? Ivan approved them only for now.

### Launch

Ask before creating accounts, changing DNS, spending money, or deploying.

1. Choose the host and set up a private test site. `.openai/hosting.json` points to the existing private Sites project, so **don't deploy to it by accident**. A separate Sites project needs its own project ID. A different host needs equivalent storage and secure sign-in.
2. Connect the built site as `ASSETS` and R2 storage as `QUOTES`. Send requests that don't match a file to the Worker. `/api/quotes` and `/quote-inbox` must always go there.
3. Set up staff sign-in and `QUOTE_INBOX_READERS`. Check that visitors can't get in by sending their own sign-in header.
4. Have the account owner add `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, and `GMAIL_SENDER` as private settings in the host. Don't put them in Git or chat. The recipients are set in the code, so use approved test recipients on the test site and restore the real ones before launch.
5. On the test site, check the quote form with and without an attachment, the saved request, the email, and the staff inbox. Send one design from `/design/` and check it arrives with its picture. Also check the redirects and that missing pages return a real 404. `/contact-us/` should return a 301.
6. Get Ivan's and Cal Wire's approval before switching cawire.com to the new site. Repeat the checks on the live site, submit `sitemap-index.xml` in Google Search Console, and watch for missing pages.

### Work you can start now

These don't need answers from Cal Wire, but ask your user which to do first:

1. Add automated checks for internal links, redirects, and the quote form, using fake storage and no real emails.
2. Compare hosting options and write a setup plan, without creating or deploying anything.
3. Check accessibility and page speed, then suggest specific fixes.

## Start your first session

1. Read this file and the README, then run `git status` and `git log --oneline -10`.
2. Run `npm ci` and `npm run build`, then make sure it builds 178 pages.
3. Tell your user in a few lines what works, what's waiting on Cal Wire, and which task you'd do next. Wait for them to choose before making changes.
