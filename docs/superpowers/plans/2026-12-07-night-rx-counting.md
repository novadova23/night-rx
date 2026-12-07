# Night Rx — Phase 1 (Counting + App Shell) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An offline iPhone web app that counts pills from one tray photo, logs and exports counts, and optionally scans the bottle barcode — the first shippable slice of Night Rx.

**Architecture:** A dependency-free static web app (vanilla ES modules, no build step) cached by a service worker. Counting runs on the phone in a Web Worker using classic image processing (tray mask → pill mask → distance-transform peaks → size-based splitting). All data lives in IndexedDB behind a small storage interface; exports are CSV and a print view (iOS "Save to PDF").

**Tech Stack:** HTML/CSS/vanilla JS (ES2022 modules), Web Worker, IndexedDB, Service Worker, Canvas. Tests: Node 22 `node:test` + `sharp` (decode fixtures, dev only), Playwright + Chrome for UI checks. Python/OpenCV allowed for one-off prototyping only, never shipped.

**Spec:** Night Rx: Design — https://claude.ai/artifact/6EQLwV6k36Nbn6VwUGCaQJ (sections Features › Count, Count log, Look and feel, Constraints). Phase 2 (IV tools, reconstitution, reference, contacts) gets its own plan once the pharmacy documents arrive.

## Global Constraints

- Works fully offline after first load; network only for DailyMed images and FDA NDC lookups, and only when online.
- No runtime dependencies or CDNs; everything shipped is our own files.
- No patient identifiers in any field; nothing leaves the phone except an NDC sent for a lookup.
- Style A "Night shift": background `#141414`, tiles `#1f1f1f`, accent teal `#1D9E75` / `#5DCAA5`, doubtful-pill ring amber `#EF9F27`.
- Motion under 300 ms; honor `prefers-reduced-motion`.
- Dot colors: teal, orange, yellow; size slider; "Only count pills on the tray" on by default.
- Accuracy gate: within ±1 of the PillEye count on all 9 fixture photos before the pharmacist sees a build.
- Photo mode only in this phase (Live mode deferred).
- Copy is sentence case, no exclamation marks in system text.

## Review Focus

1. **Dark or blurry photo** (dim narc room) → the app warns "Photo too dark/blurry, retake" instead of confidently showing a low count. Test in Task 3.
2. **Full-resolution iPhone photo (12–48 MP)** → downscaled before counting; count finishes in under 3 s and the UI never freezes. Test in Task 3.
3. **Empty tray or no tray in frame** → shows 0 with "No pills found" rather than counting tray scratches or glare. Test in Task 3.
4. **Unreadable or absent barcode** → falls back to manual NDC/name entry; never blocks a quick count. Test in Task 4.
5. **Storage failure or double-tap on Save** → one record saved, or a visible error with the count kept on screen. Test in Task 5.

---

## File Structure

```
night-rx/
  index.html               app shell, bottom bar, screen container
  styles.css               style A tokens, components, transitions
  manifest.webmanifest     name, icons, standalone display
  sw.js                    precache app files; cache-first
  icons/                   icon-180.png, icon-512.png, icon.svg
  src/app.js               router, screen transitions, boot
  src/count/engine.js      countPills(image, opts) → CountResult   (pure, worker-safe)
  src/count/mask.js        trayMask(), pillMask()
  src/count/split.js       distanceTransform(), findPeaks(), splitByArea()
  src/count/worker.js      Worker wrapper around engine
  src/count/quality.js     photoQuality(image) → {ok, reason}
  src/scan/barcode.js      decodeBarcode(image) → string|null; ndcCandidatesFromUpc(code) → string[]
  src/data/store.js        Store interface + IndexedDB impl + MemoryStore (tests)
  src/data/catalog.js      parseCsv(), importCatalog(), findByNdc()
  src/data/lookup.js       fetchDailyMedImage(ndc), fetchFdaProduct(ndc)
  src/export/csv.js        countsToCsv(records) → string
  src/export/print.js      renderPrintView(records, {photos}) → HTMLElement
  src/ui/home.js camera.js result.js log.js settings.js product.js
  tests/fixtures/          9 cropped tray photos + truth.json
  tests/*.test.mjs         node:test suites
  tests/ui/*.spec.mjs      Playwright checks
  tools/make-fixtures.py   crop photos, extract PillEye dot centers
```

---

### Task 1: Project scaffold and fixture truth set

**Files:**
- Create: `package.json`, `tools/make-fixtures.py`, `tests/fixtures/*.png`, `tests/fixtures/truth.json`, `tests/helpers/load-image.mjs`, `tests/fixtures.test.mjs`

**Interfaces:**
- Produces: `loadImage(path) → Promise<{data: Uint8ClampedArray, width: number, height: number}>` (RGBA, same shape as browser `ImageData`); `truth.json` = `[{name, file, expected, dots: [[x,y],…]}]`.

- [ ] **Step 1:** Write `tools/make-fixtures.py`: for each of the 9 pairs, crop the photo area out of the phone screenshot (find the rows between the white header and white footer), save the raw crop as `tests/fixtures/<name>.png`, and extract PillEye's orange dot centers from the dotted crop (HSV threshold on the orange `#F0703C`-ish dots, connected components, centroid). Pairs (raw, dotted, expected): yellow-cyl `15dd4a26`,`a82f4eeb`,85 · white-triangle `56d32bc3`,`8d9ae11b`,87 · purple-cap `79b24977`,`0e69b5e4`,80 · yellow-white-cap `e7b0c906`,`d39f2565`,77 · peach-round `73f1be24`,`ef95fcd0`,58 · blue-cap `31bbac2b`,`1ff413dc`,54 · white-oblong `adef5939`,`50028f78`,80 · white-round `4f4287ec`,`d921ef72`,89 · white-oval `c14485a1`,`9c70016c`,46.
- [ ] **Step 2: Write the failing test** `tests/fixtures.test.mjs`: for each truth entry, `dots.length === expected` and the fixture loads with `width > 500`.
- [ ] **Step 3:** Run `node --test tests/` → FAIL (no fixtures).
- [ ] **Step 4:** Run the script; fix thresholds until every dot count equals `expected`.
- [ ] **Step 5:** Run `node --test tests/` → PASS. Commit `chore: scaffold and fixture truth set`.

### Task 2: Counting engine

**Files:**
- Create: `src/count/mask.js`, `src/count/split.js`, `src/count/engine.js`
- Test: `tests/engine.test.mjs`

**Interfaces:**
- Consumes: `loadImage` (Task 1).
- Produces: `countPills(image, {trayOnly = true, maxSide = 1400} = {}) → {count: number, pills: Array<{x, y, doubtful: boolean}>, scale: number}` — coordinates in the input image's pixels.

- [ ] **Step 1: Write the failing tests:** for each fixture, `Math.abs(result.count - expected) <= 1`; matching detections to truth dots (nearest within 0.6 × median pill radius) gives recall ≥ 0.97 and precision ≥ 0.97; every truth dot left unmatched lies within 1.5 radii of a `doubtful: true` pill or is counted as a miss.
- [ ] **Step 2:** Run → FAIL.
- [ ] **Step 3: Implement.** Approach the tests don't determine:
  - Downscale so the long side ≤ `maxSide`.
  - `trayMask`: the tray is the large saturated-blue region; take the biggest connected blue component, fill holes, erode slightly; when `trayOnly`, discard the clear channel (low saturation, bright, along one tray edge) and anything outside.
  - `pillMask`: inside the tray, pixels whose color is far from the local tray color (Lab distance from a blurred tray-only background), plus strong-edge closure for low-contrast pills (purple on blue). Two-tone capsules join naturally because both halves differ from blue; close small gaps with a 3 px morphological close.
  - `split`: Euclidean distance transform of the pill mask; peaks = local maxima above 0.5 × median blob radius with non-max suppression at 0.8 × that radius; each blob's count = its peak count, cross-checked against `round(area / median single-pill area)`; when the two disagree by ≥ 1, take the area estimate, place the extra point(s) on the blob's long axis, and mark them `doubtful`.
  - Median single-pill area = median area of blobs with solidity > 0.9 and exactly one peak.
- [ ] **Step 4:** Run → PASS on all 9. If any fixture stays outside ±1 after honest iteration, stop and report to the pharmacist (switch to a stronger model, per spec).
- [ ] **Step 5:** Commit `feat: on-device counting engine`.

### Task 3: Photo quality, empty tray, and speed

**Files:**
- Create: `src/count/quality.js`, `src/count/worker.js`
- Test: `tests/quality.test.mjs`

**Interfaces:**
- Produces: `photoQuality(image) → {ok: boolean, reason: 'dark'|'blurry'|'no-tray'|null}`; worker message `{type:'count', bitmap, opts}` → `{type:'result', result}` or `{type:'error', message}`.

- [ ] **Step 1: Write the failing tests:** a fixture darkened to 25 % brightness → `reason === 'dark'`; a fixture with a 9 px box blur → `'blurry'`; a solid gray 1200×1600 image → `'no-tray'`; an empty-tray crop (pills painted out with tray color) → `countPills().count === 0`; a fixture upscaled to 6000×8000 counts within ±1 in under 3000 ms in Node.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement (mean luminance threshold; variance of Laplacian on the tray region; tray-mask area < 15 % of frame → no-tray). **Step 4:** Run → PASS. **Step 5:** Commit `feat: photo quality checks and count worker`.

### Task 4: Barcode decoding and NDC matching

**Files:**
- Create: `src/scan/barcode.js`, `src/data/catalog.js`
- Test: `tests/barcode.test.mjs`, `tests/catalog.test.mjs`

**Interfaces:**
- Produces: `decodeBarcode(image) → string|null` (12-digit UPC-A or 13-digit EAN-13, check digit verified); `ndcCandidatesFromUpc(code) → string[]` (the 10-digit NDC as 4-4-2, 5-3-2, 5-4-1 hyphenations); `parseCsv(text) → string[][]`; `importCatalog(rows) → Product[]` where `Product = {ndc: string /*11-digit, no hyphens*/, name, strength, form}`; `findByNdc(catalog, candidates) → Product|null` (matches on 10-digit core, ignoring hyphens and the 11-digit padding zero).

- [ ] **Step 1: Write the failing tests:** a rendered UPC-A image of `300093350101` (bars drawn in the test from the symbology table, 2 px module, light noise, 8° rotation) decodes to that string; the same with a wrong check digit → `null`; a fixture tray photo → `null`; `ndcCandidatesFromUpc('300093350101')` contains `'0009-3350-10'`; `findByNdc` finds a catalog row stored as `00093-3350-10` (11-digit form); `parseCsv` handles quoted commas and CRLF.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement scanline decoding across several rows and angles (binarize by row-local threshold, run-length widths, normalize to modules, match L/R/G patterns). **Step 4:** Run → PASS. **Step 5:** Commit `feat: barcode decode and NDC matching`.

### Task 5: Storage

**Files:**
- Create: `src/data/store.js`
- Test: `tests/store.test.mjs` (MemoryStore), `tests/ui/store.spec.mjs` (IndexedDB in Chrome)

**Interfaces:**
- Produces: `openStore() → Promise<Store>`; `Store` = `{saveCount(rec) → Promise<id>, listCounts({ndc?}) → Promise<CountRecord[]>, updateCount(id, patch), getSettings(), putSettings(obj), putProduct(p), getProduct(ndc), putImage(key, blob), getImage(key)}`; `CountRecord = {id, ts, user, count, memo, ndc|null, product|null, photoKey, pills}`. Default settings `{user: '', dotColor: 'teal', dotSize: 0.5, trayOnly: true}`.

- [ ] **Step 1: Write the failing tests:** save → list returns it newest-first; `listCounts({ndc})` filters; calling `saveCount` twice with the same `clientId` stores one record; a store whose write throws rejects with an `Error` the UI can show (MemoryStore with `failWrites: true`).
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement both stores with the same interface. **Step 4:** Run Node tests and `npx playwright test tests/ui/store.spec.mjs` → PASS. **Step 5:** Commit `feat: storage layer`.

### Task 6: App shell, icon, transitions, offline

**Files:**
- Create: `index.html`, `styles.css`, `src/app.js`, `src/ui/home.js`, `manifest.webmanifest`, `sw.js`, `icons/*`
- Test: `tests/ui/shell.spec.mjs`

**Interfaces:**
- Produces: `navigate(screen: 'home'|'camera'|'result'|'log'|'settings'|'product', params?)`; screens export `render(container, params, ctx) → void` where `ctx = {store, navigate, settings}`.

- [ ] **Step 1: Write the failing test** (iPhone 15 viewport): home shows tiles, recent-counts strip, bottom bar with center Count button; tapping Count reaches the camera screen with a slide transition (element has `data-transition="forward"`); after one load, going offline and reloading still shows home; the page has no requests to other origins.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement; transitions via the View Transitions API with a CSS slide fallback; three icon designs in `icons/` drafted as SVG, one exported to PNG with `sharp` (pharmacist picks later). **Step 4:** Run → PASS; take a screenshot and look at it. **Step 5:** Commit `feat: app shell, icon, offline`.

### Task 7: Camera and count result screens

**Files:**
- Create: `src/ui/camera.js`, `src/ui/result.js`
- Test: `tests/ui/count-flow.spec.mjs`

**Interfaces:**
- Consumes: worker (Task 3), `decodeBarcode` (Task 4), `Store` (Task 5), `navigate` (Task 6).

- [ ] **Step 1: Write the failing test:** feeding fixture `blue-cap` through the file-input path shows a count of 54±1 with that many dots; tapping a dot removes it (count −1), tapping empty tray adds one (+1); doubtful pills render with the amber ring; a typed memo is saved on the record; Save stores one record and returns to home where it appears in the recent strip; a darkened image shows the retake warning.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement: `getUserMedia` viewfinder with shutter, last-photo thumbnail, rotate and help buttons; fallback `<input type=file accept=image/* capture=environment>`; each frame before shutter is also passed to `decodeBarcode` (throttled) so a bottle in view is picked up; count number ticks up as dots land; save pulse. **Step 4:** Run → PASS; screenshot and look. **Step 5:** Commit `feat: camera and result screens`.

### Task 8: Product card and online lookups

**Files:**
- Create: `src/data/lookup.js`, `src/ui/product.js`
- Test: `tests/lookup.test.mjs` (fetch mocked), manual check on a live network

**Interfaces:**
- Produces: `fetchDailyMedImage(ndc) → Promise<Blob|null>`; `fetchFdaProduct(ndc) → Promise<Product|null>`; both resolve `null` offline or on any error within 5 s.

- [ ] **Step 1:** Verify the live endpoints before coding (DailyMed SPL search by NDC → set ID → media list, picking the principal display panel image; openFDA `drug/ndc.json`), including whether the browser can call them directly (CORS). Record the exact URLs in `lookup.js`'s header comment. If DailyMed blocks browser calls, the product card uses the photograph-the-bottle fallback only and this is reported.
- [ ] **Step 2: Write the failing tests:** mocked responses yield the image blob and product; a rejected fetch and a 6 s hang both resolve `null`.
- [ ] **Step 3:** Run → FAIL. **Step 4:** Implement; the product card shows name, strength, NDC, last count, and the cached bottle image or a "Photograph bottle" button; unknown NDC offers manual entry. **Step 5:** Run → PASS. Commit `feat: product card and lookups`.

### Task 9: Count log, history, and exports

**Files:**
- Create: `src/ui/log.js`, `src/export/csv.js`, `src/export/print.js`
- Test: `tests/export.test.mjs`, `tests/ui/log.spec.mjs`

- [ ] **Step 1: Write the failing tests:** `countsToCsv` header is exactly `Date,Time,Drug,NDC,Count,User,Memo`, quotes commas, and lists unlabeled counts with blank Drug/NDC; the log groups by drug with a per-drug history and flags a count that differs from the previous by more than 10 %; an unlabeled count can be assigned a drug; the print view lays out rows like the count sheet with optional photo thumbnails and calls `window.print()`.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement; CSV shared via the Web Share API with a download fallback. **Step 4:** Run → PASS. **Step 5:** Commit `feat: count log and exports`.

### Task 10: Settings and catalog import

**Files:**
- Create: `src/ui/settings.js`
- Test: `tests/ui/settings.spec.mjs`

- [ ] **Step 1: Write the failing test:** changing dot color to yellow and size to max re-renders the result screen dots; turning off "Only count pills on the tray" passes `trayOnly:false` to the engine; importing a CSV with `Drug,NDC` columns makes a later scan match; the name entered is stamped on new counts.
- [ ] **Step 2:** Run → FAIL. **Step 3:** Implement. **Step 4:** Run → PASS. **Step 5:** Commit `feat: settings and catalog import`.

### Task 11: Publish and verify on a phone-sized viewport

- [ ] **Step 1:** Run the full suite: `node --test tests/ && npx playwright test` → all PASS.
- [ ] **Step 2:** Publish as a multi-file artifact; open it, check the service worker registers and the page works offline after one load. If the artifact origin can't install offline, prepare the GitHub Pages fallback and tell the pharmacist which it is.
- [ ] **Step 3:** Fresh-eyes review of the whole branch against the spec; fix findings; send the pharmacist the link plus a short "how to add to Home Screen" note.
