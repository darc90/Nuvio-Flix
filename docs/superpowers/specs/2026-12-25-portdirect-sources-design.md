# Nuvio Flix — Port 4Movies, MoveNerds, PurStream (v1.0.25)

## Intent & why
Perpanjang cadangan stream direct-play yang stabil tanpa mengubah janji kurasi v1.0.24: maksimal 6 baris, tanpa scroll, tanpa `externalUrl`, VIDEASY, atau HDHub. Ketiga scraper ini berasal dari addon bawaan CinemaOS yang sudah terverifikasi langsung mengembalikan HLS `200 #EXTM3U` dari IP Cloudflare Worker tanpa header khusus.

## Goals
- Tambah 3 fetcher direct HLS: `4Movies`, `MoveNerds`, `PurStream`, semuanya diberi `name: 'NetPrime'` agar deskripsi manifest "OnlyFlix and NetPrime" tetap akurat.
- Semua stream hasil port **wajib** melewati `curateStreams()` di `handleStream` (satu titik return), sehingga tetap ≤ 6 baris, dedup `server|kualitas|bahasa`, label bersih tanpa `. HD`.
- Urutan akhir: OnlyFlix → 4Movies → MoveNerds → PurStream → CinemaOS relay.

## Non-goals / anti-goals
- Tidak menambah `externalUrl`, embed browser, VIDEASY, atau HDHub.
- Tidak mengubah OnlyFlix 4 server, logo, `resources: ["stream"]`, atau batas 6 stream.
- Tidak menambah scraper piracy baru selain ketiga yang sudah disetujui.

## Constraints
- Cloudflare Workers gratis, ES module `worker.js`, tanpa dependency baru.
- Tiap upstream dibatasi `AbortSignal.timeout(8000)` dan gagal diam-diam (`[]`) agar satu source mati tidak menggagalkan yang lain.
- Semua fetch berjalan paralel (`Promise.all`) agar latency total tidak bertambah.
- Versi dinaikkan ke `1.0.25` agar Nuvio mengambil manifest baru.

## Approaches
| | Pendekatan | Trade-off |
|---|---|---|
| A | **Tambah 3 fetcher ke `buildNetprimeStreams`, label `NetPrime`, lewat `curateStreams`** (dipilih) | Tetap 2 nama sumber di UI, 6 baris maksimal, cadangan direct HLS lebih stabil |
| B | Beri `name` sendiri-sendiri (`4Movies`, `MoveNerds`, `PurStream`) | Deskripsi manifest harus diubah, UI lebih ramai |
| C | Ganti CinemaOS sepenuhnya dengan 3 source ini | Kehilangan server CinemaOS yang sudah berjalan |

## Design
1. `fetch4MoviesStreams(tmdbId, type, season, episode)`: 1 GET `https://4movie.in/api/hubcloud?tmdb=<id>&type=<movie|tv>[&season=&episode=]`; pakai `rawUrl` (proxy `url` sering 401/429); label `4MOVIES . <quality>[ . <language>]`; `name: 'NetPrime'`.
2. `fetchMoveNerdsStreams(tmdbId, type, season, episode)`: 1 GET `https://api.movenerds.space/api/stream?tmdbId=<id>&type=<movie|tv>[&season=&episode=]`; gabungkan `primarySources` + `allProviders`, pakai proxy `url` (raw `url` 403/404 tanpa header), lewati provider `planetaryodyssey.xyz`; label `<provider> . <quality>[ . <language>]`; `name: 'NetPrime'`.
3. `fetchPurStreamStreams(tmdbId, type, season, episode, title)`: GET `https://api.purstream.ad/api/v1/search-bar/search/<title>` → pilih item id sesuai `type`/judul → GET `/api/v1/stream/<id>` atau `/api/v1/stream/<id>/episode?season=&episode=`; pakai `stream_url`; label `<source_name> . <quality>[ . <language>]`; `name: 'NetPrime'`.
4. `buildNetprimeStreams` menjalankan keempat fetcher paralel dan mengembalikan `[...fourMovies, ...moveNerds, ...purStream, ...cinemaos]`.
5. `MANIFEST.version = '1.0.25'`; deskripsi tidak berubah.

## Left to builder
Implementasi TDD, seluruh test lolos, deploy `nuvio-flix`, verifikasi live 5 judul, commit/push `worker-cloudflare` → `main`, sinkron OneDrive.