# Nuvio Flix — Kurasi Daftar Stream (v1.0.24)

## Intent & why
Daftar Source di Nuvio Flix terlalu panjang (7–21 baris per judul) sehingga harus scroll untuk memilih. Sumber ketidakarapiannya bukan banyaknya provider, melainkan duplikat server+kualitas, entri `Embed (Browser)` yang tidak direct-play di Nuvio, VIDEASY yang 403 dari IP Worker, serta label `. HD` yang menempel di semua baris.

## Goals
- Maksimal **8 stream** per judul, semuanya direct-play (`url` HLS/MP4, bukan `externalUrl`).
- Satu baris per kombinasi **server + kualitas**, tanpa duplikat label.
- Urutan prioritas jelas: OnlyFlix → CinemaOS direct → HDHub.
- Label informatif: server + kualitas + bahasa bila ada, tanpa akhiran `. HD` / `. SD` yang redundan.

## Non-goals / anti-goals
- Tidak menambah scraper baru (4Movies / MoveNerds / PurStream menyusul setelah ini).
- Tidak mengubah manifest `resources: ["stream"]`, logo, atau daftar OnlyFlix 4 server.
- Tidak membuang HDHub atau menurunkan batas 3GB.

## Constraints
- Cloudflare Workers gratis, tanpa proxy berbayar, tanpa APK.
- Nuvio tidak menyediakan filter/sort pada daftar stream, jadi kurasi harus dilakukan di `worker.js` sebelum response `/stream/...`.
- Perubahan harus tetap lolos 51 test existing + test baru, lalu deploy dan sinkron ke repo `main` / OneDrive.

## Approaches
| | Pendekatan | Trade-off |
|---|---|---|
| A | **Kurasi agresif** — buang embed & VIDEASY 403, dedup server+kualitas, cap 8, bersihkan label | Cadangan lebih sedikit, tapi semua baris valid & berbeda (dipilih user) |
| B | Kurasi + 5 embed di blok bawah | ~11–13 baris, cadangan browser tetap ada |
| C | Rapikan label/urutan saja | ~15–20 baris, keluhan scroll belum hilang |

**Dipilih: A.**

## Design
1. `resolveVidySources`: kembalikan `[]` (VIDEASY HLS `403` dari IP Worker; proxy `/vidy/m3u8` juga 502).
2. `buildNetprimeStreams`: hapus blok `embedded` (`externalUrl`), kembalikan hanya `[...god]`.
3. Fungsi baru `curateStreams(streams, limit = 8)` dipanggil sekali di `handleStream` setelah menggabungkan OnlyFlix + NetPrime + HDHub:
   - Tolak `externalUrl` dan URL duplikat.
   - Ekstrak `server` dari awal `title` (sebelum pemisah ` . `), `kualitas` (`4K|2160p|1080p|720p|480p|Auto`), dan `bahasa` (`Hindi|English|Tamil|Telugu|Multi`).
   - Dedup dengan kunci `server|kualitas|bahasa` (case-insensitive); baris pertama yang menang sesuai urutan prioritas.
   - Bersihkan label: buang suffix ` . HD` / ` . SD`, rapikan spasi; `title === description`.
   - Potong ke `limit` (8), jaga paling sedikit 1 HDHub bila tersedia dengan mengambil maksimal 2 HDHub dan 6 dari grup lain bila cukup.
4. Bump versi `1.0.24` di `MANIFEST` (`worker.js`) dan 3 assert di `test/worker.test.mjs`.
5. Tambah test: tidak ada `externalUrl`, tidak ada VIDEASY, tidak ada duplikat `server|kualitas|bahasa`, total ≤ 8, dan label tidak berakhir `. HD`.

## Left to builder
Implementasi, 51+ test, deploy ke `nuvio-flix`, commit/push `worker-cloudflare` → `main`, sinkron salinan OneDrive, lalu verifikasi live pada 5 judul uji.