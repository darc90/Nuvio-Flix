# Nuvio Flix — Kurasi Daftar Stream (v1.0.24)

## Intent & why
Daftar Source di Nuvio Flix terlalu panjang (7–21 baris per judul) sehingga harus scroll untuk memilih. Sumber ketidakarapiannya: duplikat server+kualitas, entri `Embed (Browser)` yang tidak direct-play di Nuvio, VIDEASY yang 403 dari IP Worker, label `. HD` yang menempel di semua baris, dan blok HDHub yang kini **dihapus seluruhnya** sesuai permintaan user.

## Goals
- **Hanya 2 sumber:** OnlyFlix + NetPrime (CinemaOS direct HLS). HDHub, `externalUrl`, dan VIDEASY tidak muncul lagi.
- Maksimal **6 stream** per judul, semuanya direct-play (`url` HLS/MP4).
- Satu baris per kombinasi **server + kualitas**, tanpa duplikat label.
- Urutan prioritas: OnlyFlix → CinemaOS direct.
- Label informatif: server + kualitas + bahasa bila ada, tanpa akhiran `. HD` / `. SD` yang redundan.

## Non-goals / anti-goals
- Tidak menambah scraper baru (4Movies / MoveNerds / PurStream menyusul setelah ini).
- Tidak mengubah manifest `resources: ["stream"]`, logo, atau daftar OnlyFlix 4 server (`vpn84`, `cdnm.ink`, `nontongo`, `vidfast`).
- Tidak mempertahankan HDHub sama sekali (termasuk helper, config base64, dan fixture test-nya).

## Constraints
- Cloudflare Workers gratis, tanpa proxy berbayar, tanpa APK.
- Nuvio tidak menyediakan filter/sort pada daftar stream, jadi kurasi harus dilakukan di `worker.js` sebelum response `/stream/...`.
- Perubahan harus lolos seluruh test yang tersisa + test baru, lalu deploy dan sinkron ke repo `main` / OneDrive.

## Approaches
| | Pendekatan | Trade-off |
|---|---|---|
| A | **Kurasi agresif + hapus HDHub** — buang embed, VIDEASY, HDHub, dedup server+kualitas, cap 6, bersihkan label | Hanya 2 sumber, cadangan lebih sedikit, tapi semua baris valid & berbeda (dipilih user) |
| B | Kurasi + 5 embed + HDHub di blok bawah | ~11–13 baris, cadangan tetap ada |
| C | Rapikan label/urutan saja | ~15–20 baris, keluhan scroll belum hilang |

**Dipilih: A** (diperluas dengan penghapusan HDHub penuh dapat tambahan user).

## Design
1. `resolveVidySources`: kembalikan `[]` (VIDEASY HLS `403` dari IP Worker; proxy `/vidy/m3u8` juga 502). Blok `VIDY_*` yang tak terpakai dibersihkan.
2. `buildNetprimeStreams`: hapus blok `embedded` (`externalUrl`), kembalikan hanya `[...god]` (CinemaOS relay).
3. Hapus integrasi HDHub dari `handleStream` (3 titik pemanggilan `fetchHdHubStreams`), hapus `HDHUB_BASE`, `HDHUB_CONFIG`, `HDHUB_MAX_SIZE`, `HDHUB_QUALITIES`, `toHdHubStream`, `fetchHdHubStreams`, `hdHubResolution`, `hdHubQuality`, `hdHubSource`, `isPlayableHdHubUrl`. Pertahankan `cleanHdHubText` (dipakai `scrapeCinemaOS` untuk membersihkan nama server) atau ganti nama jadi `cleanServerText`.
4. Perbarui `MANIFEST.description` menjadi `Streams from OnlyFlix and NetPrime using the catalogs built into Nuvio`.
5. Fungsi baru `curateStreams(streams, limit = 6)` dipanggil sekali di `handleStream` setelah menggabungkan OnlyFlix + NetPrime:
   - Tolak `externalUrl` dan URL duplikat.
   - Ekstrak `server` dari awal `title` (sebelum pemisah ` . `), `kualitas` (`4K|2160p|1080p|720p|480p|Auto`), dan `bahasa` (`Hindi|English|Tamil|Telugu|Multi`).
   - Dedup dengan kunci `server|kualitas|bahasa` (case-insensitive); baris pertama menang sesuai urutan prioritas.
   - Bersihkan label: buang suffix ` . HD` / ` . SD`, rapikan spasi; `title === description`.
   - Potong ke `limit` (6).
6. Bump versi `1.0.24` di `MANIFEST` (`worker.js`) dan 3 assert di `test/worker.test.mjs`.
7. Test: hapus ~20 test/fixture khusus HDHub, sesuaikan assert urutan & deskripsi, tambah test: tidak ada `externalUrl` / VIDEASY / HDHub, tidak ada duplikat `server|kualitas|bahasa`, total ≤ 6, label tidak berakhir `. HD`.

## Left to builder
Implementasi, seluruh test lulus, deploy ke `nuvio-flix`, commit/push `worker-cloudflare` → `main`, sinkron salinan OneDrive, lalu verifikasi live pada 5 judul uji.