# 2026-12-21 — Addon Nuvio Flix di Cloudflare Workers

## Intent
Addon Stremio Nuvio Flix tidak bisa di-deploy ke Render karena Render sekarang meminta kartu kredit bahkan untuk paket $0. Tujuannya: menjalankan fungsi yang sama (katalog dan stream dari onlyflix.to) di Cloudflare Workers gratis, tanpa kartu, tanpa server lokal yang harus menyala.

## Goals
- Endpoint `/manifest.json`, `/catalog/{type}/{id}.json`, `/stream/{type}/{id}.json` sesuai protokol Stremio.
- Katalog: post terbaru dari WordPress REST API `onlyflix.to`, atau pencarian bila id bukan id katalog bawaan.
- Stream: ekstrak IMDb `tt...` dari halaman detail, lalu susun 4 server (vpn84, cdnm.ink, nontongo, vidfast) seperti implementasi Node saat ini.
- Deploy lewat dashboard Cloudflare dengan akun yang sudah ada; tidak ada pembayaran.

## Non-goals / anti-goals
- Tidak memakai Render atau platform berbayar.
- Tidak menjalankan proxy ke PC lokal (pendekatan C ditolak eksplisit oleh user).
- Tidak mengubah perilaku konten/sumber video; tidak menambah login atau proteksi.

## Constraints
- Workers Free: 100.000 request/hari, 10 ms CPU per invocation, tanpa kartu kredit.
- Tidak bisa memakai `stremio-addon-sdk` langsung (kode Node); protokolnya cukup JSON.
- Id katalog berupa slug, bukan awalan `tt` — manifest tidak boleh memakai `idPrefixes` yang membatasi hanya `tt`.
- Respons harus mengizinkan CORS (`Access-Control-Allow-Origin: *`) agar Stremio bisa memanggil dari aplikasi.

## Approaches
- **A — Adaptor `stremio-addon-sdk`**: membungkus SDK Node ke Worker. Ditolak karena butuh bundler dan dependensi npm, start lebih berat.
- **B — Worker murni (dipilih)**: satu file `worker.js` tanpa dependensi, `fetch` ke WP REST API dan halaman detail. Paling ringan dan cocok dengan batas CPU Workers.
- **C — Proxy ke PC lokal**: ditolak user; mengharuskan PC aktif terus.

## Decisions (builder calls)
- Satu file `worker.js` di repo yang sama; `index.js` lama dibiarkan sebagai referensi, bukan dipakai di Workers.
- Manifest mendeklarasikan katalog `movie` dan `series`, resources `catalog` + `stream`, tanpa `idPrefixes`.
- Handler katalog: `id` `nuvio-movies` / `nuvio-series` / kosong → post terbaru; selain itu → parameter `search` pada WP REST API. pencarian Stremio `/catalog/{type}/{id}/search={query}.json` juga diterima, dan manifest mendeklarasikan `extra: [{ name: 'search', isRequired: false }]`.
- Metas memakai field Meta Preview Stremio: `id` = slug, `name` dari `title.rendered`, `releaseInfo` dari `date`, `poster` dari `_embed` bila tersedia (null bila sumber tidak menyediakan gambar).
- Handler stream: regex `/tt\d{7,8}/` pada HTML, empat URL server identik dengan `index.js`, `notWebReady: true` untuk embed selain HLS langsung.
- Deploy via Wrangler CLI (`npx wrangler deploy`) setelah editor quick-edit Cloudflare tidak bisa menerima paste kode; akun Workers gratis sudah login via browser OAuth. Tanpa kartu kredit.

## Left to builder
- Tulis `worker.js`, commit dan push ke `darc90/Nuvio-Flix`.
- Deploy via dashboard Cloudflare, periksa `/manifest.json`, satu contoh `/catalog/movie/...json`, dan satu `/stream/movie/...json`.
- Laporkan URL publik addon ke user untuk dipasang di Stremio.