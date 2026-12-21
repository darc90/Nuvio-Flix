# HDHub Streams Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nuvio Flix menampilkan stream OnlyFlix dan HDHub untuk Movie maupun Series tanpa mengubah katalog bawaan Nuvio.

**Architecture:** Tetap satu Worker `worker.js`. `handleStream()` menghasilkan stream OnlyFlix seperti sekarang, lalu menambahkan hasil `fetchHdHubStreams()` yang memanggil endpoint Stremio HDHub, membuang entri non-media, dan membentuk label `HDHub` / `[Source] . [Resolusi] . [Kualitas]`. Katalog dan manifest tetap stream-only.

**Tech Stack:** Cloudflare Workers ( vanilla JS, tanpa npm dependency ), node:test, Wrangler CLI.

**Spec:** `docs/superpowers/specs/2026-12-21-hdhub-streams-design.md`

## Global Constraints

- Balas dan dokumentasikan dalam bahasa Indonesia.
- Cloudflare Workers gratis, tanpa kartu kredit; tanpa Render dan tanpa proxy PC lokal.
- Worker murni `worker.js`; jangan menambah dependensi npm.
- Manifest tetap `resources: ["stream"]`, tanpa `catalogs`, tanpa `idPrefixes`.
- Logo tetap dilayani di `/logo.png` dengan URL `?v=1.0.8` mengikuti origin request.
- Empat URL server film OnlyFlix dan `behaviorHints` tidak diubah.
- Tiga player serial OnlyFlix tidak diubah.
- HDHub dipanggil dengan config base64 tepat: `eyJ0b3Jib3giOiJ1bnNldCIsInF1YWxpdGllcyI6IjIxNjBwLDEwODBwLDcyMHAiLCJzb3J0IjoiZGVzYyJ9`.
- TDD RED→GREEN; jalankan `node --test test/worker.test.mjs`.
- Deploy dengan `npx.cmd --yes wrangler deploy` (PowerShell menolak `npx` dan `&&`).
- Commit ke `worker-cloudflare`, merge ke `main`, push keduanya.

## Review Focus

- Entri HDHub berupa Donation/Discord/`No streams found` harus dibuang → diuji Task 1.
- `hubcloud.mov`, Google Drive, dan URL non-media lainnya harus dibuang → diuji Task 1.
- Fetch HDHub gagal atau JSON rusak harus tetap mengembalikan stream OnlyFlix → diuji Task 1.
- ID series `tt...:S:E` harus dipakai hanya untuk HDHub; Cinemeta/WP tetap memakai `tt...` tanpa suffix → diuji Task 2.
- Route `/stream/series/tt...:S:E.json` tidak boleh 404 → diuji Task 2.

---

### Task 1: HDHub movie streams

**Files:**
- Modify: `worker.js` (konstanta config + helper HDHub + cabang movie `handleStream`)
- Modify: `test/worker.test.mjs`
- Commit: design doc, plan, dan perubahan Task 1

**Interfaces:**
- Consumes: `BROWSER_UA`, `handleStream()`, `servers` movie yang sudah ada.
- Produces: `HDHUB_BASE` = `https://hdhub.thevolecitor.qzz.io/<config>`; `fetchHdHubStreams(id, type) -> Promise<Stream[]>`. `id` adalah `tt...` untuk movie atau `tt...[:S:E]` untuk series. Fungsi selalu mengembalikan array; error menjadi `[]`.

- [ ] **Step 1: Tambah fixture dan tiga tes RED**

Tambahkan di `test/worker.test.mjs`:

```js
const HDHUB_CONFIG = 'eyJ0b3Jib3giOiJ1bnNldCIsInF1YWxpdGllcyI6IjIxNjBwLDEwODBwLDcyMHAiLCJzb3J0IjoiZGVzYyJ9';
const HDHUB_MOVIE = { streams: [
  { name: '⭐ Donation needed.', url: 'https://hdhub.thevolecitor.qzz.io/donation.html' },
  { name: 'U0001f4ac Join the Discord server', url: 'https://discord.gg/wYdkgKuNGV' },
  { name: '❌ No streams found', url: 'https://discord.gg/wYdkgKuNGV' },
  { name: '4KHDHub 4K', url: 'https://r2.example/Dune.2160p.mkv', behaviorHints: { notWebReady: true, videoSize: 64890000000 } },
  { name: 'HdHub 1080p', url: 'http://hdhub.thevolecitor.qzz.io/resolve/cj/tmdb/693134/1080p.m3u8' },
  { name: 'HdHub 720p', url: 'https://hubcloud.mov/drive/abc' },
  { name: 'Pixeldrain HD', url: 'https://pixeldrain.dev/api/file/3TmnUQou?download', behaviorHints: { notWebReady: true } },
  { name: 'HdHub 1080p', url: 'http://hdhub.thevolecitor.qzz.io/resolve/cj/tmdb/693134/1080p.m3u8' }
] };
```

Tes A — `stream appends filtered HDHub movie streams with HDHub label`: mock Cinemeta `CINEMETA_MOVIE`, WP posts `[POST]`, `index.m3u8` `PLAYLIST`, halaman OnlyFlix `STREAM_PAGE`, dan URL `/stream/movie/tt1234567.json` → `HDHUB_MOVIE`. Assert: URL HDHub tepat `https://hdhub.thevolecitor.qzz.io/${HDHUB_CONFIG}/stream/movie/tt1234567.json`; `body.streams.length === 7`; 4 pertama tetap OnlyFlix persis seperti tes existing; 3 terakhir `name === 'HDHub'`; title berurutan `['4KHDHub . 2160p . 4K', 'HdHub . 1080p . HD', 'Pixeldrain . 1080p . HD']`; `description === title`; `behaviorHints[4]` = `{ notWebReady: true, videoSize: 64890000000 }`, `behaviorHints[5]` = `{ notWebReady: false }`, `behaviorHints[6].notWebReady === true`.

Tes B — `stream keeps OnlyFlix streams when HDHub fetch fails`: sama seperti Tes A tetapi handler HDHub `throw new Error('hdhub offline')`. Assert `body.streams.length === 4` dan semua `name === 'OnlyFlix'`.

Tes C — `stream keeps OnlyFlix streams when HDHub returns malformed JSON`: handler HDHub mengembalikan `new Response('<html>down</html>')`. Assert `body.streams.length === 4`.

- [ ] **Step 2: Jalankan tes dan pastikan RED**

Run: `node --test test/worker.test.mjs`
Expected: tiga tes baru FAIL karena `HDHub` belum muncul / `fetchHdHubStreams` belum ada.

- [ ] **Step 3: Implementasi helper HDHub di `worker.js`**

Tambah konstanta `HDHUB_CONFIG` dan `HDHUB_BASE` sama persis dengan nilai di Global Constraints.

Implementasi signature:
- `isPlayableHdHubUrl(raw) -> boolean`: terima `http(s)` yang mengandung `.m3u8` atau `pixeldrain.dev/api/file` atau berakhir extensi media `(\.mp4|\.mkv|\.webm|\.mov|\.avi|\.ts)`; tolak `hubcloud.mov`, `drive.google`, `docs.google`, `discord.gg`, dan `donation.html`.
- `hdHubResolution(text) -> string`: `4K`→`2160p`, lalu `2160p|1080p|720p|480p` dari teks gabungan nama+URL, fallback `1080p`. Gunakan word boundary agar `4KHDHub` tidak terpotong.
- `hdHubQuality(text) -> string`: `4K|HD|SD|CAM` dari nama dengan word boundary, fallback `HD`.
- `hdHubSource(name, url) -> string`: buang emoji, token `4K|HD|SD|CAM`, dan token resolusi dari nama dengan word boundary (`\b`), trim spasi; fallback hostname URL. `4KHDHub 4K` harus tetap menghasilkan `4KHDHub`, `HdHub 1080p` → `HdHub`.
- `toHdHubStream(entry) -> Stream | null`: kembalikan `{ name: 'HDHub', title, description: title, url, behaviorHints }`; `behaviorHints` = objek asli bila ada, else `{ notWebReady: false }`.
- `fetchHdHubStreams(id, type) -> Promise<Stream[]>`: `GET \`${HDHUB_BASE}/stream/${type}/${id}.json\`` dengan `User-Agent: BROWSER_UA`; `await response.json()`; petakan `streams`, `filter(Boolean)`, dedupe by `url` eksak, kembalikan `[]` pada error apa pun.

- [ ] **Step 4: Gabungkan di cabang movie `handleStream()`**

Ubah `return { streams: servers.map(...) }` menjadi menyimpan `const onlyFlixStreams = servers.map(...)` lalu `return { streams: [...onlyFlixStreams, ...await fetchHdHubStreams(tt, type)] }`. Jangan ubah isi `servers` satu pun.

- [ ] **Step 5: Jalankan tes dan pastikan GREEN**

Run: `node --test test/worker.test.mjs`
Expected: semua tes lulus, termasuk tiga tes baru.

- [ ] **Step 6: Commit Task 1**

```powershell
git add worker.js test/worker.test.mjs docs/superpowers/specs/2026-12-21-hdhub-streams-design.md docs/superpowers/plans/2026-12-21-hdhub-streams.md
git commit -m "feat: add filtered HDHub movie streams"
```

---

### Task 2: HDHub series streams dan route episode

**Files:**
- Modify: `worker.js` (`handleStream`, validasi route series)
- Modify: `test/worker.test.mjs`

**Interfaces:**
- Consumes: `fetchHdHubStreams(id, type)`, `resolveSlug(id, type)`, `handleSeriesStream(slug)` dari Task 1/kode existing.
- Produces: `parseImdbId(id) -> { base: string, season: string | null, episode: string | null } | null`; series stream = 3 OnlyFlix + HDHub.

- [ ] **Step 1: Tambah fixture dan tes RED series**

```js
const HDHUB_SERIES = { streams: [
  { name: '⭐ Donation needed.', url: 'https://hdhub.thevolecitor.qzz.io/donation.html' },
  { name: '4KHDHub 4K', url: 'https://r2.example/FROM.S01E01.2160p.mkv', behaviorHints: { notWebReady: true } },
  { name: 'HdHub 1080p', url: 'http://hdhub.thevolecitor.qzz.io/resolve/cj/tmdb/124364:1:1/1080p.m3u8' }
] };
```

Tes D — `series stream appends episode-specific HDHub streams`: request `/stream/series/tt9813792:1:1.json`. Mock Cinemeta `CINEMETA_SERIES`, WP tvshows `[SERIES_POST]`, halaman `SERIES_PAGE`, `ofx-players` `SERIES_PLAYERS`, dan `/stream/series/tt9813792:1:1.json` → `HDHUB_SERIES`. Assert: Cinemeta URL `.../meta/series/tt9813792.json` (tanpa suffix); WP URL mengandung `search=From`; OnlyFlix page `https://onlyflix.to/series/from-qzknu/`; HDHub URL `.../stream/series/tt9813792:1:1.json`; `body.streams.length === 5`; 3 pertama OnlyFlix; 2 terakhir `name === 'HDHub'` dengan title `['4KHDHub . 2160p . 4K', 'HdHub . 1080p . HD']`.

Tes E — `series stream without episode uses season-pack HDHub endpoint`: request `/stream/series/tt9813792.json`, handler HDHub hanya cocok dengan `/stream/series/tt9813792.json`. Assert URL HDHub tersebut dipanggil dan stream HDHub ditambahkan.

Tes F — `series route accepts IMDb id with season and episode`: request `/stream/series/tt9813792:1:1.json` dengan semua fetch mengembalikan payload kosong yang valid. Assert `res.status === 200` dan bukan `{ error: 'Not found' }`.

- [ ] **Step 2: Jalankan tes dan pastikan RED**

Run: `node --test test/worker.test.mjs`
Expected: Tes D/E FAIL karena suffix belum diteruskan; Tes F FAIL dengan 404.

- [ ] **Step 3: Implementasi `parseImdbId` dan normalisasi ID**

Tambah `parseImdbId(id)`: cocokkan `^(tt\d{7,8})(?::(\d+):(\d+))?$`; kembalikan `null` bila tidak cocok. Di `handleStream(id, type)`, hitung `const parsed = parseImdbId(id)`. Untuk `resolveSlug`, gunakan `parsed ? parsed.base : id`. Untuk `fetchHdHubStreams`, gunakan `id` utuh (termasuk `:S:E`) agar endpoint episode terpilih; movie tetap memakai `tt` dari halaman OnlyFlix.

- [ ] **Step 4: Gabungkan stream serial**

Di `handleStream`, cabang series: `const onlyFlix = await handleSeriesStream(slug)`; kembalikan `{ streams: [...onlyFlix.streams, ...await fetchHdHubStreams(id, type)] }`. Biarkan `handleSeriesStream` tidak diubah.

- [ ] **Step 5: Longgarkan validasi route series**

Ubah regex validasi `id` dari `/^[a-z0-9-]+$/` menjadi `/^(?:[a-z0-9-]+|tt\d{7,8}(?::\d+:\d+)?)$/`. Biarkan `safeDecode` dan pola path tetap.

- [ ] **Step 6: Jalankan tes dan pastikan GREEN**

Run: `node --test test/worker.test.mjs`
Expected: semua tes lulus, termasuk Tes D/E/F dan tes lama.

- [ ] **Step 7: Commit Task 2**

```powershell
git add worker.js test/worker.test.mjs
git commit -m "feat: add HDHub series streams with episode ids"
```

---

### Task 3: Versi 1.0.8, deploy, dan verifikasi live

**Files:**
- Modify: `worker.js` (MANIFEST.version)
- Modify: `test/worker.test.mjs` (dua ekspektasi versi/logo)

**Interfaces:**
- Consumes: Worker lengkap dari Task 1 dan Task 2.
- Produces: manifest `version: "1.0.8"`, logo `?v=1.0.8`, deploy live.

- [ ] **Step 1: RED versi**

Ubah dua tes manifest dari `1.0.7` menjadi `1.0.8`. Run `node --test test/worker.test.mjs`; expected FAIL.

- [ ] **Step 2: GREEN versi**

Ubah `MANIFEST.version = '1.0.8'`. Run `node --test test/worker.test.mjs`; expected semua lulus.

- [ ] **Step 3: Commit Task 3**

```powershell
git add worker.js test/worker.test.mjs
git commit -m "chore: bump addon version to 1.0.8"
```

- [ ] **Step 4: Deploy**

Run dari `C:\Users\bayua\AppData\Local\Temp\opencode\nuvio-worker`:
```powershell
npx.cmd --yes wrangler deploy
```
Expected: deploy sukses ke `nuvio-flix`.

- [ ] **Step 5: Verifikasi live**

Gunakan `fetch` / curl untuk memeriksa:
- `GET /manifest.json`: `version === "1.0.8"`, `resources === ["stream"]`, `catalogs === undefined`, logo `.../logo.png?v=1.0.8`.
- `GET /stream/movie/tt15239678.json`: ada 4 stream `OnlyFlix` dan minimal 1 stream `HDHub`.
- `GET /stream/series/tt9813792:1:1.json`: ada 3 stream `OnlyFlix` dan minimal 1 stream `HDHub`.
- `GET /stream/movie/dune-part-three.json`: status 200 (rute slug lama tetap hidup).

- [ ] **Step 6: Integrasi git**

```powershell
git push origin worker-cloudflare
git -C 'C:\Users\bayua\OneDrive\Documents\[AI CUSTOM]\Nuvio Flix' checkout main
git -C 'C:\Users\bayua\OneDrive\Documents\[AI CUSTOM]\Nuvio Flix' merge worker-cloudflare
git -C 'C:\Users\bayua\OneDrive\Documents\[AI CUSTOM]\Nuvio Flix' push origin main
```
Expected: branch `worker-cloudflare` dan `main` sinkron, live sesuai verifikasi.
