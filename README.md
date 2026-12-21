# Nuvio Flix Stremio Addon

Addon Stremio kustom untuk katalog dan streaming dari `onlyflix.to`, berjalan di Cloudflare Workers (gratis, tanpa kartu kredit).

## Install di Stremio

URL manifest: https://nuvio-flix.bayu-projects.workers.dev/manifest.json

Di Stremio: **Add-ons** → **Install from URL** → tempel URL manifest di atas → **Install**.

Katalog **Nuvio Movies** / **Nuvio Series** memuat seluruh judul OnlyFlix secara bertahap saat di-scroll (Stremio `skip`, 100 judul per halaman); kolom pencarian katalog juga tersedia. Setiap judul memuat empat server stream (vpn84, cdnm.ink, nontongo, vidfast) dengan judul `OnlyFlix` dan deskripsi `[SERVER] . [resolusi] . [kualitas]` (mis. `VPN84 . 1080p . HD`); resolusi dibaca otomatis dari playlist HLS bila tersedia, jika tidak `1080p . HD`. Logo addon di Daftar Addon memakai `NuvioFlix.png` (256×256) yang dilayani Worker di `/logo.png`.

## Serial

Katalog `Nuvio Series` membaca tipe `tvshows` OnlyFlix (7.186 judul); episode tidak dimasukkan. Pencarian memakai urutan relevansi dan mengutamakan judul persis, sehingga `From` langsung muncul saat mencari `from`. Stream serial berasal dari endpoint asli OnlyFlix `/ofx-players/<postId>?type=<type>` (VPN84, Balance, VidFast); stream film tetap memakai empat server sebelumnya.

## Deploy ulang

Dari root repo: `npx wrangler deploy` (login Cloudflare tersimpan). Konfigurasi ada di `wrangler.toml`, kode Worker di `worker.js`, tes lokal dengan `node --test`.

Implementasi Node lama (`index.js`, `stremio-addon-sdk`) tetap disimpan sebagai referensi dan tidak dipakai di Workers.
