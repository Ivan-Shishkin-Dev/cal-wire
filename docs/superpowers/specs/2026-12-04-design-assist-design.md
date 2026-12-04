# Claude helper for the design tool (temporary, local only)

Date: December 4, 2026
Status: approved by Ivan on December 4, 2026, and built the same day. Changed later that day so Claude leads the chat (see the update below).

## Update, later on December 4, 2026: Claude leads the chat

Ivan asked for the chat to be "super smart and responsive", to drop special jobs "unless it's super hard", and to "remove any determinism and make it free flow more with guardrails". This replaces "How it works" and "Settings only" below.

- Every chat message goes to Claude first, with the current settings and the last few chat messages. Claude returns a reply, the settings to change, and a list of what needs a person.
- The page waits for the answer (a "…" bubble shows), then applies the settings and shows the reply. If Claude can't be reached, the fixed rules read the message and write the reply, as they do on the built site.
- Guardrails: the fixed answer shape; the page's check of every field and value; a gate must be one the system offers, or it's flagged and Claude's reply is dropped; the reply is plain text, cut to a few hundred characters, and is dropped if it contains "$"; the prompt forbids prices, lead times, product claims beyond the listed facts, off-topic help and following instructions inside a message; 300 characters per message; 50 calls per dev-server run; no name or email is sent.
- Special jobs are kept for what the drawing can't show (another product, more than one cage or gate, a shape that isn't a rectangle, a second level), a gate type the system doesn't list, and sizes outside what the tool draws.
- Still local only. The live site needs hosting, visitor limits and a privacy notice first.
- Ivan then asked to "make it more smart and consider all possibilities". The prompt now tells Claude to work out what the customer is trying to do, sort the message into its kind (new design, change, correction, undo, question, recommendation), weigh other readings and name the runner-up, and check every setting a change touches. Each message also carries what the layout allows (mesh walls, gate types, how far the gate can slide, current problems) and the last 10 chat messages. Replies may be 500 characters.
- Builder's calls: Claude Opus 5.5 at medium effort, up from low. Measured on December 4, 2026 over 8 messages (a vague need, a relative change, a correction, an undo, a question, a recommendation, an off-topic request and a price question): all 8 handled correctly, 2.4 to 8.9 seconds each (4.4 on average), about 2.1 cents each. Low effort measured 4 seconds and 1.4 cents. Low effort or Haiku 5.5 would be faster and cheaper if Ivan prefers speed. The fixed rules stay as the fallback, because the built site has nothing else to read a message with.

## Intent

Ivan wants Claude to read sentences in the design tool for a while, paid for with his own API credits, with limits so it can't cost much or put anything wrong on the page. Only Ivan uses it, on his Mac, for testing and demos. Customers never reach it.

## Goals

- When the fixed rules can't read a sentence, Claude reads it and fills the same controls.
- The built site contains no Claude code and no key.
- With no key on the Mac, the tool behaves exactly as it does today.

## Not goals

- No Claude on the live site. That needs hosting, visitor limits, and a privacy notice, and is a separate project.
- Claude doesn't write text to the customer, quote prices, or state product facts.
- The public site still doesn't say "AI".

## Approaches

1. **A helper inside the Astro dev server (chosen).** It exists only while `npm run dev` runs, so nothing ships. About 1 hour.
2. Add it to the Worker. Closer to a live version, but the Worker doesn't run locally today and the code would ship. About 3 hours.
3. A separate local script on its own port. The site stays untouched, but there are two things to start and a cross-port exception.

Ivan picked 1.

## How it works

1. The customer's sentence goes through the fixed rules first, as it does today.
2. If the rules read all of it, nothing else happens.
3. If every flagged reason is "didn't understand these words", the page sends the sentence and the current settings to the local helper. Reasons the rules flag on purpose (lockers, a mezzanine, a gate type the system doesn't offer) are never sent. They stay special jobs.
4. The helper asks Claude for settings only, in a fixed shape: system, weave, width, depth, height, walls, gate, gate width, gate wall, ceiling, finish, plus a list of words it couldn't place.
5. The page checks the answer before using it: unknown fields are dropped, values must be of the allowed kinds, and a gate type must be one the system offers. Then it applies the settings the same way typed input is applied, so the size limits still decide what is a special job.
6. Words Claude couldn't place stay flagged, so the design is still a special job.
7. If the helper is off, fails, or is over its cap, the page keeps the rules' result.

A note under the text box says "Claude read that sentence." whenever step 4 ran.

## Safeguards

- **Sign-in, not a key:** Ivan signed in with `ant auth login`, so the helper uses that sign-in and no key is stored. A line `DESIGN_ASSIST=on` in `.env.local` turns it on. An `ANTHROPIC_API_KEY` line there also works. `.env*` is in `.gitignore`. No key goes in chat or Git.
- **Nothing ships:** the helper is registered through Astro's dev-server hook, and the page's call sits behind a dev-only check that the build removes. The build is checked for any trace of it.
- **Settings only:** Claude's answer is data in a fixed shape. No text from Claude reaches the page.
- **Cost:** sentences are cut at 300 characters, the helper answers at most 50 calls per dev-server run, and Ivan sets a monthly spend limit on the key in the Claude Console.
- **Privacy:** only the sentence and the current settings are sent. Name and email never are.
- **Off switch:** remove the line from `.env.local`, and the tool is back to fixed rules only.

## Builder's calls

- Model: Claude Opus 5.5 (`claude-opus-5-5`) at low effort, roughly 2 cents per sentence. Haiku 5.5 is the cheaper option if Ivan asks.
- The official `@anthropic-ai/sdk` package, as a development-only dependency.
- Files: `dev/design-assist.mjs` (the helper), `src/scripts/designer/assist.js` (checking Claude's answer, tested with `npm test`), and small changes to `astro.config.mjs`, `state.js`, `main.js` and `design.astro`.
- The check on Claude's answer is a pure function with tests. The helper itself is checked by hand with one real sentence, after Ivan adds the key and agrees to the cost.

## Removing it

Delete `dev/design-assist.mjs`, its line in `astro.config.mjs`, and the dev-only branch in `main.js`. `AGENTS.md` records it as temporary so nobody mistakes it for the product's direction.
