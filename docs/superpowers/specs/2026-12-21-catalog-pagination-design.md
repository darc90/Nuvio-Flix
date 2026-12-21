# 2026-12-21 — Pagination katalog Nuvio Flix

## Intent
Addon saat ini hanya mengembalikan 20 post terbaru per permintaan. User ingin seluruh judul di `onlyflix.to` dapat dijangkau dari katalog Stremio/Nuvio.

## Goals
- Katalog dapat di-scroll melewati 20 judul pertama hingga seluruh 43.631 post.
- Pencarian tetap berfungsi dan bisa dikombinasikan dengan halaman berikutnya.

## Non-goals
- Mengubah sumber konten, empat server stream, atau perilaku pencarian slug.

## Constraints
- Protokol Stremio: `skip` adalah kelipatan 100 dan katalog harus mengembalikan 100 item agar Stremio tidak berhenti pagination.
- `extraArgs` dikirim dalam satu segmen: `search=...&skip=...`.
- WordPress REST API maksimal `per_page=100`, mendukung `offset`.
- Workers gratis, tanpa dependensi npm.
- `_embed=true` dengan 100 post menghasilkan ~13 MB dan timed out; `_fields=slug,title,date,featured_media` menghasilkan ~11 KB dalam 0,4 detik. 100 post pertama tidak memiliki `featured_media`, jadi menghilangkan embed tidak mengubah poster (tetap null).

## Approaches
- **A — per_page=20 + skip**: ditolak; Stremio menganggap katalog habis bila kurang dari 100 item.
- **B — per_page=100 + offset=skip (dipilih)**: satu baris perubahan pada URL API, kompatibel dengan dokumentasi Stremio dan WP REST API.
- **C — mengambil semua post sekaligus**: ditolak; 43.631 post tidak muat dalam satu respons dan memperlambat Worker.

## Design
- Manifest: `extra: [{ name: 'search', isRequired: false }, { name: 'skip', isRequired: false }]` pada kedua katalog.
- Route `/catalog/{type}/{id}/{extraArgs}.json` mem-parse `extraArgs` dengan `URLSearchParams`; `skip` harus digit, jika tidak → 404 JSON.
- `handleCatalog(type, term, skip)` menyusun `search=...&offset=...&per_page=100&_fields=slug,title,date,featured_media`.
- User sudah mendelegasikan keputusan implementasi, sehingga desain ini langsung dijalankan tanpa babak tanya jawab.

## Left to builder
- TDD: tes manifest, per_page, skip, search+skip, id-as-search+skip, skip invalid.
- Deploy ulang Wrangler, verifikasi halaman pertama dan `skip=100` berbeda, merge ke `main`.