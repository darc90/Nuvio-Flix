# Nuvio Flix Stremio Addon

Addon Stremio kustom untuk katalog dan streaming dari `onlyflix.to`, berjalan di Cloudflare Workers (gratis, tanpa kartu kredit).

## Install di Stremio

URL manifest: https://nuvio-flix.bayu-projects.workers.dev/manifest.json

Di Stremio: **Add-ons** → **Install from URL** → tempel URL manifest di atas → **Install**.

Katalog **Nuvio Movies** / **Nuvio Series** menampilkan post terbaru; kolom pencarian katalog juga tersedia. Setiap judul memuat empat server stream (vpn84, cdnm.ink, nontongo, vidfast).

## Deploy ulang

Dari root repo: `npx wrangler deploy` (login Cloudflare tersimpan). Konfigurasi ada di `wrangler.toml`, kode Worker di `worker.js`, tes lokal dengan `node --test`.

Implementasi Node lama (`index.js`, `stremio-addon-sdk`) tetap disimpan sebagai referensi dan tidak dipakai di Workers.
