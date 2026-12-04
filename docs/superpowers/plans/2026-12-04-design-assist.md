# Claude helper for the design tool: build plan

**Goal:** On Ivan's Mac only, Claude reads a sentence the fixed rules couldn't, and fills the same controls.

**Architecture:** A dev-server-only Astro integration answers `POST /__design-assist`. The page calls it from a dev-only branch that the build removes. The page checks Claude's answer with a pure, tested function before applying it.

**Tech stack:** Astro 7 `astro:server:setup` hook, `@anthropic-ai/sdk` 1.17.0 with `zod` 4.6.7 (development only), Node's test runner.

**Spec:** `docs/superpowers/specs/2026-12-04-design-assist-design.md`

## Global constraints

- The key is read only from `.env.local` (`ANTHROPIC_API_KEY`). `.env*` is git-ignored. No key in chat, code or Git.
- The built site has no trace of the helper: no `design-assist`, no `Claude`, no Anthropic package in `dist/`.
- Claude is asked only when every flagged reason is `not-understood`.
- Claude's answer is settings only. Nothing it writes is shown as text.
- At most 50 calls per dev-server run, and 300 characters per sentence.
- Don't touch `worker/index.mjs` or `src/scripts/home.js`.

## Review focus

1. An answer with fields or values outside the allowed set: dropped, never applied.
2. A gate type the chosen system doesn't offer: flagged as not offered.
3. The helper is off, slow, fails or is over its cap: the page keeps the rules' result.
4. The design changes while Claude is answering: the newer design wins.
5. A sentence the rules flag on purpose (lockers): never sent.

## Task 1: Check Claude's answer (`src/scripts/designer/assist.js`, `state.js`)

- `readAnswer(answer, config) → { patch, unclear } | null` in `assist.js`. Tests in `tests/designer/assist.test.mjs`, written first.
- `needsHelp(sentence) → boolean` and `submitReading(state, text, reading) → state` in `state.js`. Tests in `tests/designer/state.test.mjs`, written first.
- Run `npm test`. Commit.

## Task 2: The helper (`dev/design-assist.mjs`, `astro.config.mjs`)

- Integration `designAssist()` with an `astro:server:setup` hook that serves `POST /__design-assist`.
- Reads the key with `parseEnv` from `.env.local`. No key: answers 503.
- Calls `client.messages.parse` with `claude-opus-5-5`, effort `low`, and a zod answer shape.
- Check by hand with no key: 503, and the page behaves as before. Commit.

## Task 3: The page (`assist.js`, `main.js`, `design.astro`, docs)

- `createAssist(statusElement)` in `assist.js` posts to the helper and returns a checked reading or `null`.
- `main.js` loads it only under `import.meta.env.DEV`.
- Check in the browser with a stubbed helper answer. Build, then search `dist/` for `design-assist`, `Claude` and `anthropic`: expect none.
- Update `AGENTS.md` and `README.md`. Commit.
