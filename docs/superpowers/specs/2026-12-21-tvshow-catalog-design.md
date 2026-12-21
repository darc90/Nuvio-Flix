# TV Show Catalog Support

> Date: 2026-12-21

## Root cause
OnlyFlix stores movies in WordPress type `posts` (43,631 items) and TV series in
custom post type `tvshows` (7,186 items). The addon only queried `/wp/v2/posts`,
so series such as `from-qzknu` could never appear. Series detail pages also
contain no IMDb id, so the four movie server URL patterns cannot be reused.

## Decisions (confirmed with user)
- `nuvio-series` catalog reads `/wp/v2/tvshows` with the same search/skip/100
  pagination as movies.
- Episodes (440,737 items) are not added to the catalog.
- Series streams come from OnlyFlix's own `/ofx-players/<postId>?type=<type>`
  endpoint; the page provides `data-player-post-id` and
  `data-player-content-type`.
- Series stream labels follow the existing format: name `OnlyFlix`, detail
  `HOST . RESOLUTION . QUALITY` (e.g. `VPN84 . 1080p . HD`).
- Movie behavior and the four movie streams are unchanged.

## Plan
1. RED tests: series catalog endpoint; series streams from native players;
   empty streams when the player API fails.
2. GREEN: endpoint selection by type, new series stream branch, host/quality
   parsing from player URLs and `quality` fields.
3. Search uses `orderby=relevance` and an exact-title boost so `from-qzknu` is first.
4. Deploy, verify `from-qzknu` appears and has streams, merge to main.


## Follow-up (duplicate avoidance)
Custom catalogs were removed from the manifest to avoid duplicate entries in Nuvio Search. Streams are now keyed by IMDb ID from Nuvio's built-in catalog and resolved to OnlyFlix slugs at request time. FrameX is not added as a catalog or stream source.
