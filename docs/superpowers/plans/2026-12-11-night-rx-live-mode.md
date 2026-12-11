# Live count mode — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans.

**Goal:** Live dots and count over the camera preview; shutter hands the frame to the normal result flow.
**Spec:** docs/superpowers/specs/2026-12-11-night-rx-live-mode-design.md

## Global Constraints
- Offline; no new dependencies. Rerun `node tools/build-sw.mjs` after file changes.
- Live working size 440 px (`LIVE_SIDE`; plan first said 480 — 440 measured within 1 on all fixtures, 480 missed blue-cap by 3); full counts stay at 800.
- At most one live count in flight; none while hidden, busy, or in Photo mode.

## Review Focus
1. Switching modes / leaving the screen mid-count — no stale dots, no late updates after cleanup.
2. Dots line up with pills under the preview's cover-crop for portrait and landscape frames.
3. Worker failure in live — preview keeps working, count shows "–".
4. Live never delays the shutter (an in-flight live count must not block the full count).
5. Settings default for existing installs (no countMode saved) is Photo.

### Task 1: engine working size option
`countPills(image, {workSide})`; `resample(image, side)`. Test `tests/live.test.mjs`: at 480 px every fixture is within ±2 of truth.

### Task 2: live loop and overlay
Files: `src/ui/camera.js`, `src/ui/counter.js` (`countLive(imageData)` – separate worker so the full count never waits), `styles.css`, `src/data/store.js` (countMode default).
Test `tests/ui/live.ui.mjs` with a fake camera fed from a fixture: switching to Live shows a count within ±3 of truth and dots; the choice persists; the shutter goes to the result screen.
