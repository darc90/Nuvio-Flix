# Nuvio Flix Stremio Addon

Addon Stremio kustom untuk katalog dan streaming dari `onlyflix.to`, berjalan di Cloudflare Workers (gratis, tanpa kartu kredit).

## Install di Stremio

URL manifest: https://nuvio-flix.bayu-projects.workers.dev/manifest.json

Di Stremio: **Add-ons** → **Install from URL** → tempel URL manifest di atas → **Install**.

Addon ini **tidak menyediakan katalog sendiri** — judul dan poster berasal dari katalog bawaan Nuvio, jadi tidak ada entri dobel saat mencari. Worker menerima IMDb ID dari katalog bawaan, lalu memetakannya ke slug OnlyFlix. Setiap judul memuat empat server stream (vpn84, cdnm.ink, nontongo, vidfast) dengan judul `OnlyFlix` dan deskripsi `[SERVER] . [resolusi] . [kualitas]` (mis. `VPN84 . 1080p . HD`); resolusi dibaca otomatis dari playlist HLS bila tersedia, jika tidak `1080p . HD`. Logo addon di Daftar Addon memakai `NuvioFlix.png` (256×256) yang dilayani Worker di `/logo.png`.

## Serial

Serial juga memakai katalog bawaan Nuvio. IMDb ID(serial) dipetakan ke slug `tvshows` OnlyFlix (7.186 judul); episode tidak dimasukkan. Stream serial berasal dari endpoint asli OnlyFlix `/ofx-players/<postId>?type=<type>` (VPN84, Balance, VidFast); stream film tetap memakai empat server sebelumnya. FrameX tidak ditambahkan sebagai katalog maupun server.

## Deploy ulang

Dari root repo: `npx wrangler deploy` (login Cloudflare tersimpan). Konfigurasi ada di `wrangler.toml`, kode Worker di `worker.js`, tes lokal dengan `node --test`.

Implementasi Node lama (`index.js`, `stremio-addon-sdk`) tetap disimpan sebagai referensi dan tidak dipakai di Workers.
