# Cage designer: describe it, see it in 3D

Date: December 4, 2026
Status: approved by Ivan on December 4, 2026. The same day he had the "What you said" list removed, then asked for a simple full-screen page: a chat on the left, the model filling the rest, and a Back button. That is how the page is laid out now.

## Intent

Ivan wants a creative entry on the Cal Wire homepage. A customer says or types what they need ("10 by 10 cage, 8 feet tall, sliding gate"), sees a 3D model of it, and gives an email to send the design to Cal Wire.

Why (my reading, not stated by Ivan): the quote form asks customers to describe a cage in a blank text box. A model they can see and adjust is easier, more memorable, and gives Cal Wire a cleaner spec and a lead's email.

## Decisions Ivan made

- **No AI.** The tool is deterministic: fixed rules turn words into settings. The same words always give the same result.
- **Anything unclear is a special job.** The tool doesn't guess. It tells the customer to contact Cal Wire directly.
- **Prices:** the tool may show a price only when Cal Wire has confirmed it.
- **Approach 1:** a talk-or-type box that fills in visible controls, with the 3D model updating live.

## Goals

- A customer can describe a cage or partition by voice or typing and see it in 3D within a few seconds.
- The customer can see what the tool understood and correct it by hand.
- The design reaches Cal Wire through the existing quote system, with the customer's email.
- It works in the dev server (except sending) and at 375 px wide.

## Non-goals

- No AI service, API key, or per-use cost.
- No shop drawings. The model is a concept drawing.
- No saving, sharing, or accounts.
- No products beyond Type 101, 202, and 333 cages and partitions in version 1.
- No changes to the Worker.
- No prices in version 1.

## Anti-goals

- Showing a size, option, or price Cal Wire hasn't confirmed as if it were confirmed.
- Silently guessing when the customer's words are unclear.
- Looking AI-generated: no glows, gradients, sparkle icons, or chat bubbles with a robot.

## Constraints

- Astro 7 static pages, Tailwind 4, plain scripts, no UI framework.
- Reuse the existing look: navy, amber, cool grays, Archivo, `.wrap`, `.panel`, `.btn`, `.field`, `SectionHeader`.
- Use the unslop skill's audit-then-direction process for the page's design before writing markup.
- `worker/index.mjs` is not edited. `/api/quotes` accepts `name` (100), `company` (100), `email` (150), `location` (120), `product` (150), `details` (1,400), an optional `plan` file (PDF, JPG, or PNG up to 5 MB), and `requestId` (13-digit timestamp, hyphen, UUID v4). `name`, `email`, and `details` are required.
- The Worker doesn't run in the dev server, so sending can't be tested locally.
- Product facts come from `src/data/products.json` and the PDFs in `public/docs/`.

## Approaches

1. **Talk or type, plus controls (picked).** Words set the controls. The controls show what was understood and can be changed by hand. Most forgiving, and it still feels like speaking to it.
2. **Talk or type only.** Simplest page, but a misheard word can only be fixed by rephrasing.
3. **Controls only.** Most reliable, but loses the "speak to it" part Ivan asked for.

Ivan picked 1.

## Design

### Address and entry points

- New page at `/design/`. The build goes from 177 to 178 pages.
- Homepage hero: a new first button, "Design your cage in 3D", in the primary style. "Explore products" becomes a secondary button. "View drawings & specs" stays.
- Main menu and mobile menu: add "Design" after "Products".
- The label doesn't say "AI", because the tool no longer uses AI and customers shouldn't be told it does. (My call. Ivan can override.)

### Page layout

Desktop, two halves on the shared grid:

```
+------------------------------+------------------------------+
| Describe your cage           |                              |
| [ text box     ] [mic][Update]|        3D model              |
|                              |     (drag to rotate)         |
|                              |                              |
|                              |   Concept drawing, not a     |
| What we understood           |   shop drawing               |
|  System   [Type 101 v]       +------------------------------+
|  Weave    [Square  v]        | Your design                  |
|  Width    [10 ft]            |  Type 101, square weave      |
|  Depth    [10 ft]            |  10 ft x 10 ft x 8 ft        |
|  Height   [8 ft]             |  Sliding gate, 4 ft, front   |
|  Walls    [4 sides v]        |  No ceiling, galvanized      |
|  Gate     [Sliding v] [4 ft] |  Price: Request pricing      |
|           [Front v]          |                              |
|  Ceiling  [ ]                | Email [            ]         |
|  Finish   [Galvanized v]     | [Send design to Cal Wire]    |
+------------------------------+------------------------------+
```

At 375 px: model first, then the text box, controls, summary, and email.

### One source of truth

A single `config` object holds the design. Text, voice, and controls all change `config`. The controls, the model, and the summary all redraw from it.

```
text or speech -> parse() -> patch -> config -> controls + 3D model + summary
controls ------------------------------^
```

The text box works like a command line, not a standing description:

- Pressing Enter, pressing "Update", or finishing a spoken sentence applies that sentence as a patch on the current design.
- The box then clears. The sentence appears in the chat with a short reply from the fixed rules: what changed, or why it's a special job. The settings and the email form open as pop-ups from "Settings" and "Send to Cal Wire" in the top bar. Cal Wire still receives the customer's words.
- Text and controls are equal. Whichever was used last wins for the setting it touched. Example: "10 by 10", then width set to 12 by hand, then "with a ceiling" gives 12 × 10 with a ceiling.
- A special-job reason that came from words has a Remove link in the notice. Removing it drops that sentence from the request. It doesn't undo the sentence's settings.
- "The customer's own words" in the request to Cal Wire means every sentence still in the list, in order. If they only used the controls, that part is left out.

### What the tool covers

| Setting | Choices | Source |
| --- | --- | --- |
| System | Type 101, Type 202, Type 333 | `products.json` |
| Weave (Type 101 only) | Square, diamond | `products.json` |
| Width, depth, height | Feet and inches | Customer |
| Walls | 1 (straight run), 2 (corner), 3, 4 (full enclosure) | My call |
| Gate | None, plus the gate types in that system's PDF (see below) | PDFs |
| Gate width | Feet and inches | Customer |
| Gate wall | Front, back, left, right | Customer |
| Ceiling | On or off | PDFs |
| Finish | Galvanized, powder coated | Homepage finishes section |

Defaults when nothing is said: Type 101 square weave, 10 × 10 × 8 ft, 4 walls, single swing gate 3 ft wide on the front, no ceiling, galvanized.

For 1, 2, or 3 walls, the missing sides are building walls. Depth is ignored for a straight run.

Gate types by system, taken from each PDF:

| System | Single swing | Double swing | Sliding | Double sliding |
| --- | --- | --- | --- | --- |
| Type 101 | Yes | No | Yes | Yes |
| Type 202 | Yes | Yes | Yes | No |
| Type 333 | Yes | Yes | Yes | No |

The gate control lists only that system's types. Asking in words for a type the system's PDF doesn't list is a special job. "Double gate" without "swing" or "sliding" means double sliding on Type 101 and double swing on Type 202 and 333. Switching systems when the current gate type isn't offered resets the gate to single swing.

### Parsing rules

`parse(text, config)` is a pure function. It returns a patch (only the settings the text mentions) and a list of anything it couldn't read. It doesn't touch the page.

It recognizes:

- **Sizes:** "10 by 10", "10x10", "10 x 12 x 8", "ten by twelve", "10 feet wide", "12 deep", "8 feet tall", "10 ft 6 in", `10'6"`. Two numbers are width and depth. A third is height. Number words from one to ninety-nine.
- **System:** "woven" or "101"; "welded" or "202"; "heavy duty", "6 gauge", or "333".
- **Weave:** "square", "diamond".
- **Gate:** "sliding", "slide", "swing", "hinged", "double", "no gate", a width ("4 foot gate"), and a wall ("on the left").
- **Ceiling:** "with a ceiling", "top", "roof", "no ceiling", "open top".
- **Walls:** "against a wall", "three sides", "in a corner", "two sides", "straight run", "partition wall".
- **Finish:** "galvanized", "powder coat", "powder coated". A color word is kept in the note to Cal Wire and doesn't change the model.

Each new sentence changes only what it mentions. "Make it 12 feet tall" changes the height and leaves the rest.

### Special jobs

The design becomes a special job when any of these is true:

- The text names something the tool doesn't cover: lockers, railing, infill, stairs, balcony, machine guard, window guard, rack, structural steel, mesh sheets, service window, curved, round, angled, sloped, mezzanine, two stories, or more than one gate or cage.
- A size is outside the limits below.
- Words are left over that the rules don't recognize, after ignoring filler words ("I", "need", "a", "please", "cage", "with", and so on).
- A setting conflicts with the system. For example, "diamond weave" with Type 202.

`config` holds one design plus a list of special-job reasons. There is no second "last clear" design.

- **Mixed sentences:** the parts the rules understand are applied. The rest is flagged. "12 by 20 with a mezzanine" sets 12 × 20 and flags "mezzanine".
- **Reasons from words** (something not covered, or words not recognized) are tied to their sentence. They clear only when the customer presses Remove beside the reason. Changing a control doesn't clear them, so a request for lockers stays marked.
- **Reasons from values** (a size outside the limits, a gate wider than its wall) can come from words or controls. The controls accept the value and don't clamp it. The reason clears when the value is back in range.
- **Model:** it draws the design with out-of-range sizes held at the nearest limit, so the customer isn't left with a blank screen. The controls, the summary, and the request to Cal Wire keep the size the customer asked for.
- **Notice:** it replaces the price line: "This looks like a special job. Call 951.371.7730 or email info@cawire.com and we'll work through it with you." It lists each reason, quoting the customer's words.
- **Sending:** the send form still works. The request is marked "Special job" with the reasons and the customer's exact words. (My call. It's still contacting Cal Wire directly, and it keeps the lead.)

### Limits

Stored together at the top of `src/scripts/designer/config.js` so they're easy to change. (A plain script file works in both the page and the tests without extra setup.)

| Limit | Value | Source |
| --- | --- | --- |
| Height | 7 to 12 ft | Type 202 PDF. Applied to all three systems for now. |
| Width and depth | 4 to 60 ft | Placeholder. Cal Wire to confirm. |
| Gate width | 3 to 10 ft, and narrower than its wall | Placeholder. Cal Wire to confirm. |

The page doesn't show these limits as product facts. They only decide when the tool says "special job".

### 3D model

- Drawn with three.js, added as an exact-version dependency and loaded only on `/design/`.
- A floor grid in feet. Posts at the corners and along each wall. Mesh panels use a see-through pattern: diamond for Type 101 diamond and Type 333, square for Type 101 square and Type 202. Type 333 is drawn visibly heavier.
- Pointing at the gate (or tapping it on a phone) lights it up and shows arrows for the directions it can still slide. The picture sent to Cal Wire leaves the highlight out.
- The gate is drawn in its wall at its width, in amber, so it's easy to find. A sliding gate shows its track. A double swing gate shows two leaves.
- Width, depth, and height labels sit on the model. A 6 ft figure outline stands beside it for scale.
- Drag to rotate, pinch or scroll to zoom. No auto-rotate when the visitor prefers reduced motion.
- Galvanized is drawn in light steel gray and powder coated in black.
- Caption: "Concept drawing. Cal Wire confirms the final layout."
- If the browser can't draw 3D, the page shows the text summary alone.
- Post spacing is for looks only and isn't a claim about panel widths.

### Voice

- A microphone button uses the browser's built-in speech recognition. The words appear in the text box as they're heard and are parsed when the customer stops speaking.
- If the browser doesn't have it, the button is hidden and typing still works.
- The site doesn't record or store audio. In some browsers the browser maker's servers turn the audio into text. A short line under the button says so. (Check the exact wording against current browser docs when building.)

### Summary and price

- The summary lists the design in plain words. The same text goes to Cal Wire.
- Version 1 always shows "Request pricing" on the price line. It has no price table and no price math.
- Reason: Cal Wire hasn't confirmed any prices yet, and nobody has said how Cal Wire prices (per foot, per panel, per job). A formula invented now could later show customers a total Cal Wire never confirmed.
- Showing confirmed prices is a follow-up once Cal Wire sends the list and the pricing method. The price line in the summary is where it will go.

### Sending the design

- Fields: email (required) and name (optional). Email is asked for only here. The customer can use the model freely first.
- The page posts to `/api/quotes` in the same format as the quote form:
  - `email`: as entered.
  - `name`: as entered, or the email address when blank, because the Worker requires a name.
  - `product`: built the same way as the quote form's values, from the product's `title`, for example "Woven wire partitions (square weave)".
  - `details`: "Sent from the design tool." plus the summary, "Special job" when it applies, and the customer's own words. Cut to 1,400 characters.
  - `plan`: a PNG snapshot of the model. The Worker renames it to `project-plan.png`, so the words "Sent from the design tool" in `details` are how staff tell it apart.
  - `requestId`: built the same way as in `home.js`.
- On success: "Cal Wire received your design. Reference: …". On failure, including in the dev server: "We couldn't send it. Email info@cawire.com or call 951.371.7730."
- Without JavaScript, the page shows a link to the quote form.

### Files

| File | Purpose |
| --- | --- |
| `src/pages/design.astro` | The page |
| `src/scripts/designer/parse.js` | Words to a patch. Pure, no page access. |
| `src/scripts/designer/config.js` | Defaults, limits, gate types by system, special-job checks, summary text. Pure. |
| `src/scripts/designer/model.js` | three.js scene |
| `src/scripts/designer/speech.js` | Microphone button |
| `src/scripts/designer/main.js` | Connects the pieces and sends the design |
| `tests/designer/*.test.mjs` | Tests for `parse.js` and `config.js` |
| `src/pages/index.astro`, `src/layouts/Base.astro` | Hero button and menu link |
| `AGENTS.md`, `README.md` | New page, page count, open questions for Cal Wire |

### Testing

- `parse.js` and `config.js` get tests with Node's built-in test runner (`npm test`), with no new test dependency. These are the repo's first automated tests.
- Test cases cover each rule above, one-sentence updates, text-then-control order, gate types by system, every special-job trigger, mixed sentences, and the limits.
- The page is checked by hand in the dev server on desktop and at 375 px: typing, controls, model, special-job notice, and the failed-send message.
- Sending is checked on the test site once hosting exists. No test emails go to Cal Wire.

## Left to the builder

- Exact wording of labels and messages, within the site's voice.
- Exact word lists and filler words.
- Scene details: camera angle, lighting, line weights, how the mesh pattern is drawn.
- Visual design of the page, following the unslop process and the existing styles.

## Open items for Ivan and Cal Wire

- Confirm the size limits (width, depth, gate width) and whether 7 to 12 ft applies to Type 101 and 333.
- Send the confirmed price list, and say how Cal Wire prices (per foot, per panel, per job). Price display is built after that.
- Does Type 101 come with double swing gates? Do Type 202 and 333 come with double sliding gates? Their PDFs don't list them.
- Approve the hero button wording and the "Design" menu link.

## Update, December 4, 2026: tutorial, saved chats and reset

Ivan asked for "a tutorial on how to use it at the beginning", to "save the chats for each persons profile that they enter", and for "a reset button somewhere" that confirms first.

- **Tutorial:** a first visit opens a "How it works" pop-up with four steps: describe it, look around, fine-tune in Settings, send it. A button in the top bar opens it again.
- **Profiles:** the same pop-up has an optional name. With a name, the chat and the design are saved in the browser's local storage under that name and restored when it's entered again on that device. Names already saved there are listed as quick picks. A new name keeps the work on screen if it had no name yet. Otherwise it starts fresh. A blank name stops saving.
- **Builder's calls:** storage is the browser only, because the site has no accounts and the Worker isn't to be changed. So a profile doesn't follow the customer to another device, and anyone using the same browser can open it. Each profile keeps its newest 100 chat messages. Saved data is checked field by field before it's used, so a damaged or edited entry can't put a bad value into the design.
- **Reset:** a "Reset" link above the chat opens "Start over?". Cancel has the focus. "Yes, start over" clears the chat and returns the design to the starting cage, for the saved profile too.
- An answer from Claude that arrives after a reset or a profile switch is dropped.
