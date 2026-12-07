# Night Rx

Offline pill counting and shift tools for an overnight long-term-care pharmacist. Phase 1: count pills from a tray photo, fix the dots by tapping, log and export counts, optionally scan the stock bottle.

No build step and no dependencies: the app is the files in this folder (`index.html`, `styles.css`, `sw.js`, `manifest.webmanifest`, `src/`, `icons/`).

## Put it on an iPhone

The app must be served over HTTPS for the camera and offline install to work. Any static host does (GitHub Pages, Netlify, Cloudflare Pages):

1. Upload this folder as it is.
2. Open the address in Safari on the iPhone while you have signal.
3. Wait for the "Offline ready" badge on the home screen.
4. Share button, then "Add to Home Screen".

From then on it opens from the Home Screen with no connection. Counts, photos and settings live on that phone only; use Export in the count log to take them elsewhere.

## How counting works

Everything runs on the phone (`src/count/`), at an 800 px working size:

1. Model the blue tray's colour and glare; pixels that do not fit are pill material (`mask.js`).
2. Measure isolated pills to learn one pill's size, shape and colour.
3. Correct for perspective (far pills look smaller).
4. Isolated blobs count as one pill; piles are explained by placing the learned pill shape (`split.js`).
5. Leftover pill material is counted by area and flagged as doubtful (amber ring).

It is tuned for a dark blue counting tray. Always check the dots before saving a count.

## Develop

```
node --test                 # engine, barcode, storage, export tests
npm run test:ui             # browser tests (needs Playwright's library and Chrome)
node tools/report.mjs       # count vs PillEye on the nine test photos
node tools/build-sw.mjs     # REQUIRED after adding or changing any app file (offline file list)
```

`tests/fixtures/` holds nine tray photos with PillEye's dot positions (`truth.json`) as the answer key.
