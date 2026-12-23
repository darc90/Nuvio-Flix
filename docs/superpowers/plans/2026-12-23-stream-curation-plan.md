# Nuvio Flix Stream Curation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make Nuvio Flix show a short, de-duplicated list of direct-play streams from OnlyFlix and CinemaOS only, with HDHub, embeds, and VIDEASY removed.

**Architecture:** All curation happens in `worker.js` right before `/stream/...` returns: drop upstream sources that cannot direct-play, then pass the combined list through `curateStreams()` which normalizes labels, de-duplicates by `server|quality|language`, and caps at 6. `test/worker.test.mjs` exercises the Worker through `w.fetch()` with a mocked global `fetch`.

**Tech Stack:** Cloudflare Workers (ES module `worker.js`, WebCrypto), Node built-in test runner (`node --test test/worker.test.mjs`), Wrangler CLI.

**Spec:** `docs/superpowers/specs/2026-12-23-stream-curation-design.md`

## Global Constraints
- Manifest `resources: ["stream"]`, no `catalogs`, no `idPrefixes`, `version: '1.0.24'`, logo `https://<origin>/logo.png?v=1.0.24` derived from `MANIFEST.version`.
- OnlyFlix 4 servers stay (`vpn84`, `cdnm.ink`, `nontongo`, `vidfast`), `CAM` → `HD`, vpn84 HLS resolution probe unchanged.
- No HDHub anywhere in stream output; no `externalUrl`; no VIDEASY direct HLS.
- Max 6 streams per `/stream/...` response, all direct-play (`url` present, `notWebReady: false`).
- Future sources (4Movies / MoveNerds / PurStream) must also pass through `curateStreams()` when added.
- `/vidy/m3u8` route and its test remain untouched (harmless, no stream output).

## Review Focus
- CinemaOS relay returns more than 6 sources with repeated `server|quality|language` → `curateStreams` de-duplicates and caps 6 (Task 2 test).
- Existing OnlyFlix labels end in `. HD` → curator strips the redundant suffix while keeping server, quality, and language (Task 2 test).
- OnlyFlix and CinemaOS both fail → response is `{ streams: [] }`, no `externalUrl` fallback (Task 2 test).
- Manifest description still mentions HDHub or version stays `1.0.23` → Task 1 test.
- A future source added outside `handleStream`'s curator call would bypass the 6-stream cap → Task 2 test asserts the final response, not the helper alone.

---

### Task 1: Remove HDHub, VIDEASY inline, and embeds; bump to 1.0.24

**Files:**
- Modify: `worker.js` (`MANIFEST`, `resolveVidySources`, `buildNetprimeStreams`, `handleStream`, HDHub helpers)
- Modify: `test/worker.test.mjs` (manifest assertions, HDHub fixtures/tests, VIDEASY/embed tests)

**Interfaces:**
- Consumes: existing `scrapeCinemaOS(tmdbId, type, season, episode, imdbId, title, year)` returning stream objects `{ name: 'NetPrime', title, description, url, behaviorHints }`.
- Produces: `buildNetprimeStreams(...)` returning only CinemaOS direct streams; `handleStream` no longer calls `fetchHdHubStreams`; `MANIFEST.version === '1.0.24'` and `MANIFEST.description === 'Streams from OnlyFlix and NetPrime using the catalogs built into Nuvio'`.

- [ ] **Step 1: Update manifest assertions and add a no-HDHub/no-embed assertion in `test/worker.test.mjs`**
  - Change `'1.0.23'` → `'1.0.24'` in all three manifest assertions.
  - Change description assertion to `'Streams from OnlyFlix and NetPrime using the catalogs built into Nuvio'`.
  - Run `node --test test/worker.test.mjs` and confirm those assertions fail against current `worker.js`.

- [ ] **Step 2: Remove HDHub, VIDEASY inline, and embeds in `worker.js`**
  - `resolveVidySources`: return `[]` at the top (keep VIDY crypto constants and `/vidy/m3u8` route intact).
  - `buildNetprimeStreams`: return `[...god]` only; delete `NETPRIME_SERVERS` and the `embedded` map.
  - `handleStream`: remove all three `fetchHdHubStreams(...)` calls, returning only OnlyFlix + `netprime` (or `netprime` when no slug).
  - Delete `HDHUB_BASE`, `HDHUB_CONFIG`, `HDHUB_MAX_SIZE`, `HDHUB_QUALITIES`, `toHdHubStream`, `fetchHdHubStreams`, `hdHubResolution`, `hdHubQuality`, `hdHubSource`, `isPlayableHdHubUrl`; keep `cleanHdHubText` (used by `scrapeCinemaOS`).
  - Set `MANIFEST.version = '1.0.24'` and the new `MANIFEST.description`.

- [ ] **Step 3: Delete HDHub-specific tests and rewrite VIDEASY/embed/order tests in `test/worker.test.mjs`**
  - Delete HDHub fixtures (`HDHUB_CONFIG`, `HDHUB_MOVIE_URL`, `HDHUB_MOVIE`, `HDHUB_SERIES`, `hdHubSeriesUrl`, `mockMovieWithHdHub`, `mockSeriesWithHdHub`, `hdHubJson` if unused) and every `test(...)` whose name mentions HDHub.
  - Update `'stream probes the HLS playlist and fetches HDHub'` to `'stream probes the HLS playlist without calling HDHub'`, asserting `urls.length === 2` and `urls[1] === 'https://v.vpn84.xyz/tt1234567/index.m3u8'`.
  - Replace the two `VIDEASY and NetPrime embeds` tests with tests asserting no `externalUrl` and no `VIDEASY` title for movie and series `tt` requests (mock `cinemaos.in/player` with a minimal valid `scrapeToken` + relay payload so CinemaOS direct streams appear; otherwise assert `body.streams` contains no `externalUrl`).
  - Replace `'stream order is OnlyFlix then NetPrime then HDHub'` with `'stream order is OnlyFlix then NetPrime'` asserting names `['OnlyFlix','OnlyFlix','OnlyFlix','OnlyFlix', ...NetPrime]` with zero `'HDHub'`.

- [ ] **Step 4: Run the full test suite**
  - Run: `node --test test/worker.test.mjs`
  - Expected: all remaining tests PASS.

- [ ] **Step 5: Commit**

```bash
git add worker.js test/worker.test.mjs
git commit -m "feat: remove HDHub, embeds and VIDEASY inline; bump to 1.0.24"
```

### Task 2: Add `curateStreams` with label cleanup, de-duplication, and 6-stream cap

**Files:**
- Modify: `worker.js` (add `curateStreams`, call once in `handleStream`)
- Modify: `test/worker.test.mjs` (add curation tests)

**Interfaces:**
- Consumes: `handleStream`'s combined array of OnlyFlix + NetPrime stream objects `{ name, title, description, url, behaviorHints }`.
- Produces: `curateStreams(streams, limit = 6)` returning a cleaned array of at most `limit` streams with `title === description`.

- [ ] **Step 1: Write failing curation tests in `test/worker.test.mjs`**
  - `test('curated stream response has no externalUrl, VIDEASY, HDHub or ". HD" suffix')`: mock a `tt` movie whose CinemaOS relay returns sources including a `VIDEASY` server and duplicate `Cynis - 1080p . HD` entries; assert `body.streams.length <= 6`, zero `externalUrl`, no `/VIDEASY|HDHub/i` in titles, no title ending `. HD`, and `title === description` on every row.
  - `test('curated streams deduplicate by server, quality and language')`: same mock with `Ronin - Auto` twice and `Cynis - 1080p` three times; assert each `server|quality|language` key appears once.
  - `test('curated stream response is empty when both OnlyFlix and CinemaOS fail')`: mocks return errors; assert `{ streams: [] }`.
  - Run `node --test test/worker.test.mjs` and confirm the new tests FAIL (function/behavior not present).

- [ ] **Step 2: Implement `curateStreams` in `worker.js` and call it from `handleStream`**
  - Signature `function curateStreams(streams, limit = 6)`.
  - Skip any stream with `externalUrl` or duplicate `url`.
  - Parse `title`: split on `' . '`, take `server` from the first segment (strip trailing ` - <language/quality>`), extract `quality` matching `/\b(4K|2160p|1080p|720p|480p|Auto)\b/i`, extract `language` matching `/\b(Hindi|English|Tamil|Telugu|Multi)\b/i`.
  - Key `${server}|${quality}|${language}` lowercased; keep first occurrence.
  - Clean label: join non-empty `[server, quality, language]` with `' . '` (drop redundant `'HD'`/`'SD'` tokens), set `title` and `description` to the cleaned label.
  - Return `.slice(0, limit)`.
  - In `handleStream`, wrap the final `{ streams: [...] }` in `curateStreams([...])` for both `series` and `movie` branches (single point of return).

- [ ] **Step 3: Run the full test suite**
  - Run: `node --test test/worker.test.mjs`
  - Expected: all tests PASS.

- [ ] **Step 4: Commit**

```bash
git add worker.js test/worker.test.mjs
git commit -m "feat: curate stream list to six labeled direct-play rows"
```

### Task 3: Deploy, sync repo `main` and OneDrive, verify live

**Files:**
- Modify: `C:\Users\bayua\OneDrive\Documents\[AI CUSTOM]\Nuvio Flix\worker.js`
- Modify: `C:\Users\bayua\OneDrive\Documents\[AI CUSTOM]\Nuvio Flix\test\worker.test.mjs`

**Interfaces:**
- Consumes: committed `worker-cloudflare` branch from Tasks 1–2.
- Produces: live `https://nuvio-flix.bayu-projects.workers.dev/manifest.json` at version `1.0.24`; `main` and OneDrive copies identical to `worker-cloudflare`.

- [ ] **Step 1: Deploy**
  - Run: `npx wrangler deploy`
  - Expected: `Published nuvio-flix` with no errors.

- [ ] **Step 2: Verify live responses**
  - Fetch `/manifest.json`: assert `version === '1.0.24'`, `resources === ['stream']`, description mentions OnlyFlix and NetPrime only.
  - Fetch `/stream/series/tt2531336:1:1.json`, `/stream/movie/tt1375666.json`, `/stream/series/tt4574334:1:1.json`, `/stream/movie/tt0111161.json`, `/stream/series/tt0903747:1:1.json`: for each assert `streams.length <= 6`, no `externalUrl`, no `/VIDEASY|HDHub/i` title, no duplicate `server|quality|language`, and no title ending `. HD`.

- [ ] **Step 3: Sync OneDrive and push both branches**
  - Copy `worker.js` and `test/worker.test.mjs` to `C:\Users\bayua\OneDrive\Documents\[AI CUSTOM]\Nuvio Flix\`.
  - Push `worker-cloudflare`, then merge into `main` and push `main` (PowerShell: separate lines, no `&&`).

- [ ] **Step 4: Commit any pending sync files and report install URL**
  - Install URL: `https://nuvio-flix.bayu-projects.workers.dev/manifest.json` (user must reinstall for `1.0.24`).