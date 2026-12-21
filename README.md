# Nuvio Flix Stremio Addon

Custom Stremio addon built with `stremio-addon-sdk`.

## Deployment on Render
1. Push this folder to a GitHub repository.
2. Create a new **Web Service** on Render and connect your repository.
3. Build Command: `npm install`
4. Start Command: `npm start`
## Install di Stremio (Cloudflare Workers)

Addon aktif di: https://nuvio-flix.bayu-projects.workers.dev/manifest.json

Di Stremio: **Add-ons** → **Install from URL** → tempel URL manifest di atas → **Install**.
Katalog: Nuvio Movies / Nuvio Series. Setiap judul memuat 4 server stream.

Deploy ulang: `npx wrangler deploy` dari root repo (login Cloudflare sudah tersimpan). Gratis, tanpa kartu kredit.