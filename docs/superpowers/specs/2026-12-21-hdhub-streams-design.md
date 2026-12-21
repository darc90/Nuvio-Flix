# HDHub streams di dalam Nuvio Flix

> Tanggal: 2026-12-21

## Intent
User ingin banyak pilihan playback di satu addon yang sama: Nuvio Flix tetap
menampilkan provider OnlyFlix **dan** HDHub, baik untuk Movie maupun Series.
Katalog/poster tetap bawaan Nuvio, addon tetap stream-only, tanpa baris katalog
dobel.

## Goals
- Movie dan Series menampilkan stream OnlyFlix lebih dulu, lalu stream HDHub.
- Label HDHub mudah dibedakan: baris pertama `HDHub`, baris kedua
  `[Source] . [Resolusi] . [Kualitas]`.
- Kegagalan HDHub tidak boleh menghilangkan stream OnlyFlix.

## Non-goals
- Tidak memasang manifest HdHub langsung di Nuvio.
- Tidak menambah `catalogs`, poster, atau resource baru ke manifest.
- Tidak mengubah URL dan `behaviorHints` keempat server OnlyFlix.
- Tidak mengubah FrameX/Framezoo.

## Approaches
1. **Bungkus HDHub di Worker (dipilih).** Satu endpoint Streamio kita yang
   menggabungkan OnlyFlix + HDHub. Katalog tidak berubah, label bisa diatur,
   stream noise bisa difilter. Trade-off: Worker perlu memanggil API pihak
   ketiga dan hidup matinya mengikuti HDHub.
2. Pasang manifest `com.stremio.HdHub` langsung. Cepat, tapi manifestnya
   membawa `catalog` dan label tidak bisa dikustom → risiko katalog dobel.
3. Ganti OnlyFlix dengan HDHub. Melanggar syarat sumber awal.

## Keputusan teknis (delegasi user)
- Config HDHub dipakai tetap dari CineWave:
  `{"torbox":"unset","qualities":"2160p,1080p,720p","sort":"desc"}`,
  dikodekan base64 di URL. Tanpa npm dependency.
- Movie: `GET /<config>/stream/movie/<tt>.json`.
- Series: `GET /<config>/stream/series/<tt>[:<season>:<episode>].json`.
  Route Worker diperlonggar menerima `tt1234567:1:1`. Jika Nuvio mengirim
  hanya `tt1234567`, dipakai endpoint series tanpa episode (paket season).
- Stream OnlyFlix series tetap seperti sekarang (3 player asli OnlyFlix);
  stream HDHub ditambahkan di belakangnya. Saat ada `:S:E`, HDHub mengambil
  episode yang tepat.
- Filter HDHub: terima hanya URL http(s) yang merupakan `.m3u8` atau file
  media langsung (termasuk `pixeldrain.dev/api/file`). Buang entri Donation,
  Discord, `No streams found`, `hubcloud.mov`, dan Google Drive karena bukan
  media yang bisa langsung diputar.
- `behaviorHints` HDHub diteruskan apa adanya; jika tidak ada, pakai
  `{ notWebReady: false }`.
- Dedupe berdasarkan URL final, kasus sensitif. Tidak ada batas jumlah stream;
  filter saja yang dipakai.
- Source: nama stream HDHub dibersihkan dari token resolusi/kualitas/emoji,
  fallback hostname URL. Contoh `4KHDHub 4K` → `4KHDHub . 2160p . 4K`,
  `HdHub 1080p` → `HdHub . 1080p . HD`.
- Resolusi: `2160p|1080p|720p|480p` dari nama atau URL, fallback `1080p`.
  Kualitas: `4K|HD|SD|CAM` dari nama, fallback `HD`.
- Versi manifest naik ke `1.0.8`, sehingga logo URL ikut `?v=1.0.8`.

## Implementasi
1. RED: tes movie HDHub append + label + filter; tes series dengan dan tanpa
   `:S:E`; tes fallback saat HDHub gagal; tes versi/logo.
2. GREEN: tambah konstanta config, `fetchHdHubStreams()`, helper parsing,
   gabung di `handleStream()`, longgarkan regex route series.
3. Jalankan `node --test test/worker.test.mjs` sampai semua lolos.
4. Deploy via `npx.cmd --yes wrangler deploy`, verifikasi manifest, movie,
   series, dan slug lama secara live.
5. Commit/push ke `worker-cloudflare`, merge ke `main`, push `main`.

## Catatan implementasi

Versi final yang di-deploy adalah `1.0.11`. Selain rencana awal, HDHub tetap ditampilkan saat OnlyFlix tidak menemukan judul atau halaman detailnya tidak memiliki IMDb id, entri promo dibuang juga berdasarkan nama, dan fetch HDHub memakai `AbortSignal.timeout(5000)`.
