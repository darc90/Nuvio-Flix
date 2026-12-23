# Port 4Movies, MoveNerds, PurStream Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (Native, chosen by user). Steps use checkbox (`- [ ]`) syntax.

**Goal:** Add three verified direct-HLS sources behind the existing 6-row curated `NetPrime` stream list.

**Architecture:** `buildNetprimeStreams` runs four independent fetchers in parallel (`4Movies`, `MoveNerds`, `PurStream`, `scrapeCinemaOS`) and returns their combined direct-play streams; `handleStream` keeps OnlyFlix first and applies the existing `curateStreams()` at its single return point.

**Tech Stack:** Cloudflare Workers ES module `worker.js`, Node built-in test runner, Wrangler CLI.

**Spec:** `docs/superpowers/specs/2026-12-25-portdirect-sources-design.md`

## Global Constraints
- `MANIFEST.version = '1.0.25'`, `resources: ['stream']`, description `Streams from OnlyFlix and NetPrime using the catalogs built into Nuvio`, logo `?v=1.0.25`.
- No `externalUrl`, no VIDEASY, no HDHub, no duplicate `server|quality|language`, max 6 streams per response.
- All new streams use `name: 'NetPrime'`, have `url` and `behaviorHints: { notWebReady: false }`.
- Existing mocks in `test/worker.test.mjs` return `{}` for unmocked URLs, so adding three fetchers must not break existing 43 tests.

## Review Focus
- Unmocked/404 upstream responses → must silently yield `[]` and not add `externalUrl` or throw.
- 4Movies proxy `url` (401/429) vs `rawUrl` (200 HLS) → must use `rawUrl`.
- MoveNerds raw `url` (403/404) vs proxy `url` (200 HLS) and `planetaryodyssey.xyz` → must use proxy URL and skip that provider.
- PurStream series vs movie stream endpoint shape → must pick matching search item id and add `/episode?season=&episode=` for series.
- Overflow with 4 OnlyFlix + >2 extra direct sources → `curateStreams` must still cap at 6 and preserve OnlyFlix priority.

---

### Task 1: Add three direct-HLS fetchers and wire into `buildNetprimeStreams` (v1.0.25)

**Files:**
- Modify: `worker.js` (`MANIFEST.version`, new fetchers, `buildNetprimeStreams`)
- Modify: `test/worker.test.mjs` (version assertions, new fetcher tests, integration curation test)

**Interfaces:**
- Consumes: `BROWSER_UA`, `scrapeCinemaOS(tmdbId, type, season, episode, imdbId, title, year)`, `curateStreams(streams, limit = 6)`.
- Produces: `fetch4MoviesStreams(tmdbId, type, season, episode)`, `fetchMoveNerdsStreams(...)`, `fetchPurStreamStreams(tmdbId, type, season, episode, title)`, each returning `{ name: 'NetPrime', title, description, url, behaviorHints: { notWebReady: false } }[]`.

- [ ] **Step 1: Write failing tests for the three fetchers and version bump**
  - Update the 3 `'1.0.24'` assertions in `test/worker.test.mjs` to `'1.0.25'`.
  - Add tests through `w.fetch()` with mocked upstreams:
    - `4Movies`: assert request URL has `tmdb` and `type=movie`, uses `rawUrl` not proxy `url`, yields `NetPrime` direct stream with `720p`/`English`.
    - `MoveNerds`: assert request URL has `tmdbId` and `type=tv&season=1&episode=1`, uses proxy `url`, skips `planetaryodyssey.xyz`, yields direct `NetPrime` streams.
    - `PurStream`: assert search + `/stream/<id>` (movie) and `/stream/<id>/episode?season=1&episode=1` (series), uses `stream_url`, yields direct `NetPrime` streams.
    - `integration`: combined mocked responses from 4Movies + MoveNerds + PurStream + CinemaOS + 4 OnlyFlix → assert `streams.length <= 6`, first 4 `OnlyFlix`, no `externalUrl`, no duplicate `server|quality|language`, no `. HD` suffix.
  - Run `node --test test/worker.test.mjs` and confirm failures.

- [ ] **Step 2: Implement in `worker.js`**
  - Helper `formatSourceLabel(server, quality, language)` returning `[server.toUpperCase(), quality, language].filter(Boolean).join(' . ')`.
  - `fetch4MoviesStreams`: GET `https://4movie.in/api/hubcloud?tmdb=${tmdbId}&type=${isSeries ? 'tv' : 'movie'}` plus season/episode for series; keep entries with `rawUrl` matching `/^https:\/\/.*\.m3u8(?:\?|$)/i`; quality from `entry.quality`; language from `entry.languageName` when in `Hindi|English|Tamil|Telugu|Multi|Original \(OST\)`.
  - `fetchMoveNerdsStreams`: GET `https://api.movenerds.space/api/stream?tmdbId=${tmdbId}&type=${isSeries ? 'tv' : 'movie'}` plus season/episode for series; flatten `primarySources` and `allProviders`; keep `s.url` when `/^https:\/\//.test(s.url)` and decoded `url` param does not include `planetaryodyssey.xyz`; server = first token of `s.name` split on `•` or `(`; quality from `s.quality`; language from `s.language` map (`en`→`English`, `hi`→`Hindi`, `ta`→`Tamil`, `te`→`Telugu`).
  - `fetchPurStreamStreams`: GET `https://api.purstream.ad/api/v1/search-bar/search/${encodeURIComponent(title || '')}` (skip if no title); pick first item with `id` and matching `type` (`tv` for series, `movie` for movie), prefer exact normalized title; GET `https://api.purstream.ad/api/v1/stream/${id}` or `.../stream/${id}/episode?season=${season || 1}&episode=${episode || 1}`; keep `sources[]` with `stream_url` matching `/^https:\/\/.*\.m3u8(?:\?|$)/i`; parse `source_name` split on `|` into server, quality, language.
  - Each fetcher wraps fetch+parse in `try/catch`, uses `AbortSignal.timeout(8000)`, dedupes by URL, caps at 6 entries.
  - `buildNetprimeStreams`: `const [fourMovies, moveNerds, purStream, cinemaos] = await Promise.all([...])`; return `[...fourMovies, ...moveNerds, ...purStream, ...cinemaos]`.
  - Set `MANIFEST.version = '1.0.25'`.

- [ ] **Step 3: Run full test suite**
  - Run `node --test test/worker.test.mjs`; expect all tests PASS.

- [ ] **Step 4: Commit**
  - `git commit -m "feat: port 4Movies, MoveNerds and PurStream direct HLS into curated NetPrime list"`

### Task 2: Deploy, live verify, sync branches and OneDrive

- [ ] **Step 1: Deploy** — `node "C:\Program Files\nodejs\node_modules\npm\bin\npx-cli.js" wrangler deploy`
- [ ] **Step 2: Verify live** — `/manifest.json` version `1.0.25`; the 5 test titles: `<= 6` streams, no `externalUrl`/VIDEASY/HDHub, no duplicate `server|quality|language`, no `. HD` suffix, at least one non-OnlyFlix direct HLS.
- [ ] **Step 3: Sync** — push `worker-cloudflare`, merge into `main` on `origin/main`, push `main`, copy `worker.js` + `test/worker.test.mjs` to OneDrive copy, run tests there from workspace path.