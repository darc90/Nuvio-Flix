# Stream Labels & Addon Logo Design

> Date: 2026-12-21

## Goal
Replace generic source labels ("Server 1"–"Server 4") with labels of the form
`OnlyFlix [host] . [resolution] . [quality]`, and make the Nuvio Flix addon
show the existing `nuvio-tray.png` in Nuvio's Addon list.

## Decisions (confirmed with user)
- Host names are the real hostnames: `vpn84`, `cdnm.ink`, `nontongo`, `vidfast`.
- Resolution is detected automatically from the stream when available;
  embedded players fall back to `1080p`. Quality comes from OnlyFlix's
  published quality badge; fallback `HD`.
- The exact PNG bytes are embedded in the Worker and served at `/logo.png`,
  so the logo works without a PC and without external hosting.
- Manifest `logo` is derived from the incoming request URL (works on any
  workers.dev deployment, not only the production one).

## Label construction
- `name`: `OnlyFlix ${host}`.
- `title` and `description`: `OnlyFlix ${host} . ${resolution} . ${quality}`.
- Resolution sources, in order: `RESOLUTION=WxH` in the HLS playlist
  (vpn84), `HD 1080p`-style text on the OnlyFlix detail page, then `1080p`.
- Playlist fetch uses a 3 s timeout; any error is ignored and falls back.
- Quality: `of-quality-badge--*` / `Video quality: XX` on the detail page,
  uppercased; fallback `HD`.

## Logo delivery
- Constant `LOGO_BASE64` holds the base64 of
  `C:\Users\bayua\OneDrive\Documents\[AI CUSTOM]\Nuvio Local\assets\nuvio-tray.png`.
- `GET /logo.png` decodes it to bytes and returns `image/png` with CORS and
  a one-day cache header.
- `/manifest.json` returns `{ ...MANIFEST, logo: new URL('/logo.png', request.url).href }`.
- Version bumps to `1.0.2`.

## Non-goals
- No change to the four stream URLs or their `behaviorHints`.
- No change to catalog pagination.
- No modification of the Nuvio Local app source.
