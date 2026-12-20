# Analisis APK OnlyFlix

Target: `OnlyFlix.apk` (wrapper WebView for onlyflix.to)

| Item | Value |
|---|---|
| File | `C:\Users\bayua\OneDrive\Documents\[AI CUSTOM]\APK Modify\[APK SOURCE]\OnlyFlix.apk` |
| Size | 2,195,680 bytes |
| SHA256 | `3735B54738DA4017745C8CF01E34583BE4DF39B72B532D71481F69A1F8690490` |
| Package | `to.onlyflix.app` |
| Version | 1.0.12 (versionCode 13) |
| SDK | min 24, target 35, compile 36 |
| Entries | 127 (single APK, no split) |
| Signing | `META-INF/ONLYFLIX.RSA` |

## 1. Kesimpulan

APK ini **bukan aplikasi streaming sendiri**. Ia adalah *WebView wrapper* yang memuat
`https://onlyflix.to/` (WordPress + plugin `onlyflix-pwa`). Semua logika katalog, detail,
search, dan playback ada di JavaScript situs; DEX hanya mengatur browser, login Google,
cookie session, dan cek update/notification.

Bukti:

- `classes.dex` 5.46 MB, Kotlin, tanpa `lib/*.so` dan tanpa `assets/index.android.bundle` → bukan Flutter/React Native/Cordova.
- Tidak ada string `m3u8`, `hls`, `/api/`, atau endpoint katalog/stream di DEX.
- Tidak ada bundle JS di `assets/` (hanya `assets/dexopt/baseline.prof*`).
- Hanya 2 REST native yang dipanggil: `onlyflix-pwa/v1/native-config` dan `ofa/v1/auth/google/*`.
- Hanya 1 host HTTP: `onlyflix.to`.

Konsekuensi: untuk scraping/streaming harus menelusuri JS situs (network/browser), bukan APK.
APK tidak menyimpan API key, base URL konten, atau signature playback.

## 2. Fingerprint dan metode

- Fingerprint: DEX + Kotlin, tanpa native lib, tanpa JS bundle → aplikasi Kotlin native.
- Tools: jadx 1.5.1 (gagal hang dengan `--deobf`), apktool 2.11.1 (smali), scan string DEX.
- Environment offline: tidak ada upload/kirim file; tool dan output hanya lokal.
- Output decompile disimpan di `C:\Users\bayua\AppData\Local\Temp\opencode\onlyflix-apktool`
  (smali); folder `apk-decompiled` di project masih kosong karena jadx dihentikan.

## 3. Arsitektur aplikasi

| Komponen | Peran |
|---|---|
| `MainActivity` | WebView fullscreen, loading `https://onlyflix.to/`, cookie pref `onlyflix_native_app=1`, UA `OnlyFlixAndroidApp/<ver>`, JS bridge `PageStateBridge.setPlayerModalOpen`, back handling, timeout 5 s, pesan error offline/server |
| `MainActivity$OnlyFlixChromeClient` | Membuka login Google via Chrome Custom Tab (`androidx.browser`) |
| `MainActivity$OnlyFlixWebViewClient` | Izin host `onlyflix.to` + subdomain, intercept skema auth app |
| `NativeGoogleAuth` | Alur OAuth: prepare → Custom Tab → claim, simpan ticket/proof/expires di SharedPreferences |
| `NativeConfigClient` | GET `native-config`: versi terbaru, `apk_url`, notifikasi |
| `NativeConfigJobService` + `NativeNotificationManager` | Job periodik fetch config, tampilkan notifikasi update |
| `BootReceiver` | `BOOT_COMPLETED` |
| `CrashReporter` / `CrashActivity` | Crash handling di process `:crash` |

Manifest: `INTERNET`, `ACCESS_NETWORK_STATE`, `POST_NOTIFICATIONS`, `RECEIVE_BOOT_COMPLETED`.
`usesCleartextTraffic="true"` (tidak dipakai; semua trafik HTTPS).
Activity utama `singleTask`, intent filter skema `to.onlyflix.app.auth` host `google` path `/complete`.

## 4. Endpoint native

| Host | Method | Path | Auth | Source |
|---|---|---|---|---|
| onlyflix.to | GET | `/wp-json/onlyflix-pwa/v1/native-config` | publik, tanpa cookie | `NativeConfigClient.fetch` |
| onlyflix.to | POST | `/wp-json/ofa/v1/auth/google/native/prepare` | challenge nonce | `NativeGoogleAuth` (prepare) |
| onlyflix.to | POST | `/wp-json/ofa/v1/auth/google/native/claim` | `ticket`+`proof` | `NativeGoogleAuth` (claim) |
| onlyflix.to | GET | `/wp-json/ofa/v1/auth/google/start` | Google OAuth | dibuka di Custom Tab via `launchUrl` |

### 4.1 `GET /wp-json/onlyflix-pwa/v1/native-config`

- Headers: `Accept: application/json`, `User-Agent: OnlyFlixAndroidNative/<version>`.
- Timeout 5 s, no cache, tanpa cookie/auth.
- Response JSON yang dibaca:
  - `latest_version` (string)
  - `latest_version_code` (long)
  - `minimum_version_code` (long)
  - `apk_url` (string)
  - `update_title` (default `A new OnlyFlix app is available`)
  - `update_message` (default `Download the latest OnlyFlix APK.`)
  - `notification`: `enabled` (bool), `id`, `title`, `body`, `url`
- Tidak mengembalikan base URL/katalog/stream. Fungsinya cek update + notifikasi.
- Dipanggil `NativeNotificationManager.checkAsync` (job service/notifikasi), bukan untuk streaming.

### 4.2 `POST /wp-json/ofa/v1/auth/google/native/prepare`

Headers: `Content-Type: application/json; charset=utf-8`, `Accept: application/json`,
`Origin: https://onlyflix.to`, `X-OFA-Native: 1`, `Cache-Control: no-store`,
`User-Agent: OnlyFlixAndroidApp/<version>`. Timeouts 15 s/20 s, redirect dimatikan.

Request: `{ "challenge": "<sha256 hex 64 char>" }`

Respons (200): `{ "ticket": "<43 char base64url>", "launchUrl": "...", "expiresAt": <epoch ms> }`

`launchUrl` wajib berupa `https://onlyflix.to/wp-json/ofa/v1/auth/google/start?nativeTicket=<ticket>&proof=<proof>`
(app memvalidasi path + `nativeTicket`).

### 4.3 `POST /wp-json/ofa/v1/auth/google/native/claim`

Headers sama dengan prepare. Request: `{ "ticket": "...", "proof": "..." }`

Respons 200: `{ "status": "complete", "cookies": ["onlyflix_account_session=...; ..."] }`

App hanya meneruskan bila `status == "complete"` dan ada cookie berawalan
`onlyflix_account_session=`; jika tidak, error `Could not finish sign-in...`.

### 4.4 `/wp-json/ofa/v1/auth/google/start`

Bukan dipanggil native secara langsung. `launchUrl` dari prepare mengarah ke endpoint ini;
server memulai OAuth Google lalu redirect ke skema app.

## 5. Alur autentikasi Google (ringkas)

1. App buat nonce acak 32 byte (`SecureRandom`), Base64 URL-safe tanpa padding → 43 char.
2. `challenge = SHA-256(nonce)` hex (64 char).
3. `POST native/prepare {challenge}` → `ticket` (43 char base64url) + `launchUrl` + `expiresAt`.
4. App simpan `ticket`, `proof`, `expires` di SharedPreferences; buka `launchUrl` di Chrome Custom Tab.
5. Login Google di browser; server redirect ke `to.onlyflix.app.auth://google/complete?ticket=...&proof=...`.
6. App terima via intent filter (skema `to.onlyflix.app.auth`, host `google`, path `/complete`, tanpa userinfo/port),
   cek `ticket` dengan perbandingan konstan (`MessageDigest.isEqual`) dan masa berlaku (~1 menit).
7. `POST native/claim {ticket, proof}` → server set cookie session; app baca `Set-Cookie`.
8. App tulis `onlyflix_account_session` ke `CookieManager` untuk `https://onlyflix.to/`, flush, muat home.

Cookies:

- `onlyflix_native_app=1` — di-set app sebelum setiap load:
  `Domain=onlyflix.to; Path=/; Max-Age=31536000; Secure; SameSite=Lax`.
- `onlyflix_account_session` — dari server (session login; jangan di-commit).
- Pref app: `onlyflix_android_preferences`; key sementara `ticket`, `proof`, `expires`.
- Key web (lihat script injeksi): `onlyflix_google_handoff`, `onlyflix_native_notifications`,
  `onlyflix_updates`, `onlyflix_background`.

## 6. Alur scraping/playback

- Native tidak memanggil endpoint katalog/search/detail/stream dan tidak mem-parsir m3u8.
- App hanya: set cookie pref → muat situs → menangkap event modal player/trailer
  (`setPlayerModalOpen`) untuk UI/overlay → back/close.
- Semua request konten terjadi di halaman (WordPress REST/Admin-Ajax) dengan cookie session
  dan browser UA; source video (m3u8/mp4) dan kualitas dipilih player web.
- Strategi scraping yang berlaku: replay sesi browser (`onlyflix_account_session` + UA + referer)
  terhadap `onlyflix.to`, atau analisis JS/network halaman untuk menemukan endpoint REST/Admin-Ajax.
  APK sendiri tidak memberi base URL konten/API key.

## 7. Host/domain target

| Host | Jenis |
|---|---|
| `onlyflix.to` | situs utama, REST WP, halaman `/account/`, `/wp-json/ofa/v1/auth/google/*`, `/wp-json/onlyflix-pwa/v1/native-config` |
| `*.onlyflix.to` | subdomain yang diizinkan WebView |
| `to.onlyflix.app.auth` | skema deep link app (bukan HTTP) |
| Google Accounts | via Custom Tab (tanpa endpoint langsung di APK) |
| `apk_url` dari `native-config` | host unduhan APK, dinamis (tak diketahui statis) |

## 8. Catatan

- Tidak ada API key/client secret hardcoded; auth pakai challenge/proof (gaya PKCE) dan cookie session.
- `usesCleartextTraffic=true` di manifest, tetapi semua endpoint yang dipakai HTTPS.
- Cookie `onlyflix_account_session` adalah credential bearer; rawan jika bocor.
- Analisis statis saja; tanpa capture runtime/JS situs. Tidak ada exploit/tooling dihasilkan.

## 9. Langkah berikutnya

1. Analisis JS/network `onlyflix.to` (DevTools) untuk endpoint katalog/search/playback.
2. Untuk otomasi login: reproduksi `prepare → Custom Tab → claim`; `ticket/proof` tidak bisa diforul tanpa nonce valid.
3. Hasil smali/disassembly: `C:\Users\bayua\AppData\Local\Temp\opencode\onlyflix-apktool`.
