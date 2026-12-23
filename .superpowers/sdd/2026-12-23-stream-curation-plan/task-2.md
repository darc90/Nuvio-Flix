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

