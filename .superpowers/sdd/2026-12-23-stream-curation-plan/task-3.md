### Task 3: Deploy, sync repo `main` and OneDrive, verify live

**Files:**
- Modify: `C:\Users\bayua\OneDrive\Documents\[AI CUSTOM]\Nuvio Flix\worker.js`
- Modify: `C:\Users\bayua\OneDrive\Documents\[AI CUSTOM]\Nuvio Flix\test\worker.test.mjs`

**Interfaces:**
- Consumes: committed `worker-cloudflare` branch from Tasks 1–2.
- Produces: live `https://nuvio-flix.bayu-projects.workers.dev/manifest.json` at version `1.0.24`; `main` and OneDrive copies identical to `worker-cloudflare`.

- [ ] **Step 1: Deploy**
  - Run: `npx wrangler deploy`
  - Expected: `Published nuvio-flix` with no errors.

- [ ] **Step 2: Verify live responses**
  - Fetch `/manifest.json`: assert `version === '1.0.24'`, `resources === ['stream']`, description mentions OnlyFlix and NetPrime only.
  - Fetch `/stream/series/tt2531336:1:1.json`, `/stream/movie/tt1375666.json`, `/stream/series/tt4574334:1:1.json`, `/stream/movie/tt0111161.json`, `/stream/series/tt0903747:1:1.json`: for each assert `streams.length <= 6`, no `externalUrl`, no `/VIDEASY|HDHub/i` title, no duplicate `server|quality|language`, and no title ending `. HD`.

- [ ] **Step 3: Sync OneDrive and push both branches**
  - Copy `worker.js` and `test/worker.test.mjs` to `C:\Users\bayua\OneDrive\Documents\[AI CUSTOM]\Nuvio Flix\`.
  - Push `worker-cloudflare`, then merge into `main` and push `main` (PowerShell: separate lines, no `&&`).

- [ ] **Step 4: Commit any pending sync files and report install URL**
  - Install URL: `https://nuvio-flix.bayu-projects.workers.dev/manifest.json` (user must reinstall for `1.0.24`).