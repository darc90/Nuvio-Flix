# Nuvio Flix ke Cloudflare Workers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menjalankan addon Stremio Nuvio Flix (katalog + 4 server stream dari onlyflix.to) di Cloudflare Workers gratis tanpa kartu kredit.

**Architecture:** Satu Worker murni tanpa dependensi npm yang meneruskan tiga endpoint protokol Stremio ke WordPress REST API dan halaman detail onlyflix.to. File `index.js` lama tetap sebagai referensi; tidak dipakai di Workers.

**Tech Stack:** Cloudflare Workers (ES module `export default { fetch }`), Web Fetch API, Node built-in test runner untuk verifikasi lokal.

**Spec:** `docs/superpowers/specs/2026-12-21-cloudflare-workers-addon-design.md`

## Global Constraints

- Workers Free: 100.000 request/hari, 10 ms CPU per invocation, tanpa kartu kredit.
- Endpoint: `/manifest.json`, `/catalog/{type}/{id}.json`, `/stream/{type}/{id}.json`.
- Manifest: `id: "org.nuvioflix"`, resources `["catalog","stream"]`, types `["movie","series"]`, **tanpa** `idPrefixes`.
- Katalog id `nuvio-movies`, `nuvio-series`, atau kosong → post terbaru; id lain → query `search`. Route `/catalog/{type}/{id}/search={query}.json` dan `extra: [{ name: 'search', isRequired: false }]` di manifest.
- Stream: regex `/tt\d{7,8}/`, empat URL server persis seperti `index.js`, `notWebReady: true` untuk embed.
- Semua respons JSON harus punya `Access-Control-Allow-Origin: *`.
- Tidak boleh memakai proxy PC lokal, Render, atau platform berbayar.

## Review Focus

- WP REST API gagal atau mengembalikan non-array → katalog harus `{ metas: [] }`, bukan crash. Test: mock fetch mengembalikan `{ error: "..." }`, harapkan metas kosong.
- Query pencarian mengandung spasi/karakter khusus → harus di-encode. Test: id `"dune part two"` → URL mengandung `search=dune%20part%20two`.
- Halaman detail tanpa `tt...` → stream kosong, bukan stream dengan URL null. Test: mock HTML tanpa tt → `{ streams: [] }`.
- Route tidak dikenal → 404 dengan body JSON, bukan HTML error. Test: `/nope` → status 404.
- CORS preflight `OPTIONS` → 204/200 dengan header allow-origin/allow-methods. Test: OPTIONS → status < 300 dan header benar.

---

### Task 1: Worker dan tes lokal

**Files:**
- Create: `worker.js`
- Create: `test/worker.test.mjs`

**Interfaces:**
- Consumes: kontrak endpoint dari spec.
- Produces: `worker.js` default export `{ fetch(request: Request): Promise<Response> }`; tes memanggil `worker.fetch(new Request(url))` dan mengurai `response.json()`.

- [ ] **Step 1: Tulis tes gagal untuk manifest dan CORS**

`test/worker.test.mjs`: muat source `worker.js` lewat `readFile` lalu `import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'))`. Set `globalThis.fetch` mock. Assert: GET `/manifest.json` → 200, `id === "org.nuvioflix"`, `resources` deep-equal `["catalog","stream"]`, `types` deep-equal `["movie","series"]`, `idPrefixes === undefined`, header `access-control-allow-origin === "*"`.

- [ ] **Step 2: Jalankan tes, pastikan gagal**

Run: `node --test test/worker.test.mjs`
Expected: FAIL karena `worker.js` belum ada.

- [ ] **Step 3: Buat `worker.js` dengan handler manifest**

Buat route dispatcher untuk `/manifest.json`, `/catalog/{type}/{id}.json`, `/stream/{type}/{id}.json`; helper `json(data, status = 200)` yang menambahkan header CORS; tangani `OPTIONS` lebih dulu. Manifest sesuai Global Constraints.

- [ ] **Step 4: Jalankan tes manifest**

Run: `node --test test/worker.test.mjs`
Expected: PASS untuk tes manifest/CORS.

- [ ] **Step 5: Tambah tes gagal untuk katalog**

Assert: id `nuvio-movies` → fetch URL tanpa parameter `search`; id `"dune part two"` → URL mengandung `search=dune%20part%20two`; post mock dengan `slug`, `title.rendered`, `date`, `_embedded["wp:featuredmedia"][0].source_url` → meta dengan `id === slug`, `type === "movie"`, `name`, `releaseInfo` 4 digit, `poster`; mock `{ error: "..." }` → `metas: []`.

- [ ] **Step 6: Implementasi handler katalog di `worker.js`**

Gunakan `encodeURIComponent(id)` hanya bila id bukan katalog bawaan. `resp.json()` dibungkus `try/catch`, `Array.isArray` guard, `per_page=100&_embed=true`.

- [ ] **Step 7: Jalankan tes katalog**

Run: `node --test test/worker.test.mjs`
Expected: PASS semua.

- [ ] **Step 8: Tambah tes gagal untuk stream**

Assert: HTML mock mengandung `tt1234567` → 4 stream dengan nama `Server 1..4`, URL persis: `https://v.vpn84.xyz/tt1234567/index.m3u8`, `https://share.cdnm.ink/embed/imdb/tt1234567`, `https://sv2.nontongo.stream/soap/movie/tt1234567`, `https://vidfast.vc/movie/tt1234567`; `behaviorHints.notWebReady` false untuk Server 1 dan true untuk sisanya. HTML tanpa tt → `{ streams: [] }`. Route `/nope` → 404 JSON.

- [ ] **Step 9: Implementasi handler stream dan fallback 404 di `worker.js`**

Ambil `id` dari URL yang sudah di-decode, fetch `https://onlyflix.to/${id}/` dengan User-Agent browser, ekstrak tt dengan regex, susun stream, filter bila tidak ada tt.

- [ ] **Step 10: Jalankan seluruh tes**

Run: `node --test test/worker.test.mjs`
Expected: PASS semua tes (manifest, katalog, stream, 404, CORS).

- [ ] **Step 11: Commit**

```bash
git add worker.js test/worker.test.mjs
git commit -m "feat: add Cloudflare Worker addon with local tests"
```

### Task 2: Deploy di dashboard Cloudflare dan verifikasi

**Files:**
- Modify: `README.md` (tambah URL install Stremio setelah deploy)

**Interfaces:**
- Consumes: isi `worker.js` dari Task 1.
- Produces: URL publik `https://<nama>.workers.dev`, tercatat di README.

- [ ] **Step 1: Buka dashboard Cloudflare**

Buka `https://dash.cloudflare.com/` di browser. Jika belum login, minta user login. Tidak boleh ada langkah Add Card.

- [ ] **Step 2: Buat Worker**

Workers & Pages → Create → Create Worker → nama `nuvio-flix` → Deploy. Ganti kode editor dengan seluruh isi `worker.js`, lalu Save and Deploy.

- [ ] **Step 3: Verifikasi tiga endpoint**

Buka `<url>/manifest.json` → JSON with `id: org.nuvioflix`. Buka `<url>/catalog/movie/nuvio-movies.json` → JSON `{metas:[...]}`. Buka salah satu `<url>/stream/movie/<slug>.json` → JSON `{streams:[...]}` bila halaman hanyaflix.to memuat tt. Catat hasilnya.

- [ ] **Step 4: Tulis URL ke README dan commit**

Tambah bagian "Install di Stremio" berisi URL manifest. Commit `docs: add Stremio install URL` dan push.

- [ ] **Step 5: Laporkan ke user**

Sampaikan URL manifest dan cara menambahkannya di Stremio (Add-ons → Install from URL).