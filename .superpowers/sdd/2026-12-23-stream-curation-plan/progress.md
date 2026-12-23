# SDD ledger — stream curation + Source 1/2 redesign
Spec: docs/superpowers/specs/2026-12-23-stream-curation-design.md
Mode: native (inline execution)
Status: COMPLETE
- v1.0.24 (303f115): removed HDHub/embeds/VIDEASY, curateStreams(limit=6), 43/43 tests.
- v1.0.25 (640c040): ported 4Movies/MoveNerds/PurStream direct HLS into curated NetPrime, 47/47 tests.
- v1.0.27 (9c9a6ab): renamed group headers OnlyFlix/NetPrime -> Source 1/Source 2; balanced 2+4 interleaved allocation; standard server casing; 51/51 tests; deployed 2730d824.
- v1.0.28: Source 1 slot raised to 4 (4+4, max 8 rows); Source 2 still 4; standard casing kept (VPN84 uppercase). 51/51 tests; deployed 9ba0d228; live 6 titles verified; main + worker-cloudflare pushed; OneDrive synced.
- v1.0.30 (18dead0): PurStream generic "Source N" quality inferred from playlist path (/4k -> 2160p, else 1080p) because Workers cannot reach free.finepulfe.xyz (fetch "Not found"); probe kept for other sources. Removed /debugprobe,/debugfetch. 52/52 tests; deployed 3e98a87d; live tt22084616 shows "Pulse . 1080p"; main 1cc1229 pushed; OneDrive copy 52/52.


## 2026-12-23 — 1080p/720p cap

- curateStreams now drops 4K/2160p and sorts 1080p before 720p/480p/Auto.
- Tests updated: 4K playlist test asserts filtering; ordering expectations updated for quality rank.
- v1.0.32 deployed (version ID dbddd3b2-9292-4df2-9536-5d8397b82856), live URL https://nuvio-flix.bayu-projects.workers.dev
- 52/52 tests pass; main merged and pushed (4e5b92e); OneDrive synced.


## 2026-12-23 — release tag auto-detect

- detectQuality() added: reads CAM/HDTS/WEB-DL/WEBRip/BluRay/2160p/1440p/1080p/720p/480p from source quality/name fields before probe/infer.
- Curate falls back to the label quality segment; QUALITY_RANK ranks BluRay < WEB-DL < WEBRip < HDTS < CAM below 720p/480p/Auto.
- v1.0.33 deployed (3a47bcf8-ca69-4a55-ae2c-3aabd26160cc); 53/53 tests pass.
