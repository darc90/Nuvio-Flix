# SDD ledger — plan: docs/superpowers/plans/2026-12-21-hdhub-streams.md
Pre-flight: already in linked worktree at C:/Users/bayua/AppData/Local/Temp/opencode/nuvio-worker on branch worker-cloudflare.
Pre-flight: Task 2 consumes fetchHdHubStreams(id, type) from Task 1 — signature matches; no conflict.
Pre-flight: Task 3 consumes final Worker from Tasks 1+2 — version bump independent; no conflict.
Ruling: bash script unavailable, workspace dibuat manual; npm install dilewati karena Worker tanpa dependency dan tes memakai node:test bawaan.
Task 1: Ruling: tes lama 'stream probes only the HLS server playlist' diperbarui dari 2 menjadi 3 URL karena satu fetch HDHub memang diharapkan — bukan regresi.
Task 1: complete (commit movie HDHub, tests 35/35 pass)
Task 2: Ruling: tes lama 'series stream uses OnlyFlix native players' diperbarui untuk mengharapkan satu fetch HDHub tambahan — perilaku baru memang disengaja.
Task 2: complete (commit series HDHub, tests 38/38 pass)
Task 3: complete (commit version bump, tests 38/38 pass)
Task 3: Ruling: HDHub tetap ditampilkan saat OnlyFlix tidak menemukan judul — live tt15239678 sebelumnya 0 stream padahal HDHub punya source; mengubah perilaku agar user tetap punya pilihan, dengan risiko stream HDHub saja.
Task 3: complete (commit no-match fallback + version 1.0.9, tests 40/40 pass)
Task 3: Ruling: halaman detail OnlyFlix tanpa IMDb id juga harus tetap mengembalikan HDHub — live tt15239678 masih 0 karena slug ketemu tetapi page tidak punya tt; versi naik 1.0.10.
Task 3: complete (commit page fallback, tests 41/41 pass)
Live: deploy version 367f7a1e then 4cec7c8 fix; cache-buster check manifest 1.0.10, tt31378509 4 OnlyFlix + 14 HDHub, tt15239678 9 HDHub, tt9813792:1:1 3 OnlyFlix + 2 HDHub, slug lama 200.
Git: worker-cloudflare pushed (ok).
Review: fixed two Important findings (name-based promo filtering, 5s abort timeout) plus minor cleanups; 42/42 pass. Deployed 1.0.11.
Git: push branch ok, merge+push main ok (git -C with quoted path; initial workdir attempt failed, corrected).
