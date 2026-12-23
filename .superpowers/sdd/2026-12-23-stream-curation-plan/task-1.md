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

