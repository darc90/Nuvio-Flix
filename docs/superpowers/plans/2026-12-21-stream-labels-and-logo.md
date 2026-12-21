# Stream Labels & Addon Logo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show labeled sources (`OnlyFlix [host] . [resolution] . [quality]`) and the Nuvio tray logo in the addon list.

**Architecture:** Extend the single-file Cloudflare Worker: derive stream labels from the detail page plus an optional HLS playlist probe, and serve the embedded PNG from a new route referenced by the manifest.

**Tech Stack:** Cloudflare Workers (vanilla JS), Node built-in test runner, no npm dependencies.

**Spec:** `docs/superpowers/specs/2026-12-21-stream-labels-and-logo-design.md`

## Global Constraints

- Keep `worker.js` dependency-free and importable as a data URL by the tests.
- Keep the four stream URLs and `behaviorHints` unchanged.
- Indonesian responses to the user; commits in English.
- Free-tier Cloudflare only; no paid services, no local PC dependency.

## Review Focus

- Playlist timeout/failure must never remove streams — test: stream request with a rejecting playlist fetch still returns four streams with fallback labels.
- A master playlist with `RESOLUTION=3840x2160` must map to `2160p` — test: mocked playlist produces that label for vpn84 only.
- Embed servers must not trigger a playlist probe — test: fetched URL list contains only the detail page plus the vpn84 playlist.
- Detail page without a quality badge must still produce `HD` — test: fallback quality.
- Logo bytes must be the exact PNG from Nuvio Local — test: `/logo.png` PNG signature and byte length match the source file.

---

### Task 1: Label streams with host, detected resolution and quality

**Files:**
- Modify: `test/worker.test.mjs`
- Modify: `worker.js`

**Interfaces:**
- Consumes: existing `handleStream(id)`.
- Produces: `streams[].name = 'OnlyFlix <host>'`, `streams[].title` and `.description = 'OnlyFlix <host> . <resolution> . <quality>'`.

- [ ] **Step 1: Write failing tests** for host-based names, full label format, playlist resolution detection, embed fallback, quality fallback, and playlist failure fallback. Route mocked fetches by URL.
- [ ] **Step 2: Run `node --test` and confirm only the new assertions fail.**
- [ ] **Step 3: Implement label derivation in `worker.js`** with a 3 s playlist timeout and page-based quality fallback.
- [ ] **Step 4: Run `node --test`; all tests pass.**
- [ ] **Step 5: Commit** `test: label OnlyFlix streams by host, resolution and quality`.

### Task 2: Serve the tray logo and reference it from the manifest

**Files:**
- Modify: `test/worker.test.mjs`
- Modify: `worker.js`
- Modify: `wrangler.toml` (no change expected; verify only)

**Interfaces:**
- Consumes: `MANIFEST`, `json()`, `CORS`.
- Produces: `GET /logo.png`; manifest `logo` URL ending in `/logo.png`; version `1.0.2`.

- [ ] **Step 1: Write failing tests** for PNG signature/length, CORS on `/logo.png`, request-derived manifest logo URL, and version `1.0.2`.
- [ ] **Step 2: Run `node --test` and confirm only the new assertions fail.**
- [ ] **Step 3: Embed the exact PNG as `LOGO_BASE64`, add the route, and return the derived logo from the manifest handler.**
- [ ] **Step 4: Run `node --test`; all tests pass.**
- [ ] **Step 5: Commit** `feat: serve Nuvio tray logo from the addon worker`.

### Task 3: Deploy and verify live

**Files:**
- Modify: `README.md`, `progress.md` (documentation only)

- [ ] **Step 1: Deploy with `npx.cmd --yes wrangler deploy` from the worktree.**
- [ ] **Step 2: Verify live manifest logo/version, `/logo.png` bytes, and one stream label set.**
- [ ] **Step 3: Merge to `main`, run `node --test` there, push both branches.**
