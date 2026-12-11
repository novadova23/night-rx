# Night Rx — Live count mode (short design)

Approved in chat 2026-12-11.

**Intent:** Like PillEye's Live mode: dots on the pills in the camera preview with a running count, so the
pharmacist can frame the tray (and tilt away from glare) before taking the photo. Works offline — the
counter runs on the phone.

**Behaviour**
- Live / Photo switch on the Count screen; the last choice is remembered (settings.countMode, default 'photo').
- In Live, the existing counter runs on small frames (480 px long side, about a quarter of the work) in the
  worker, one frame at a time, so the preview never stutters; about 1–2 updates a second on a phone.
- Dots (user's colour and size; doubtful ones amber) and a running count are drawn over the preview.
- Shutter freezes the frame and goes to the normal result screen, which recounts at full resolution; the
  saved number is always the full count. Barcode pick-up keeps working.
- Live counting pauses when the screen is hidden or the camera is off.

**Approaches:** (1) same counter on smaller frames — chosen: one counter, fixes improve both modes;
(2) a separate fast blob counter — faster but the two could disagree.

**Known limit:** glare / tray-rim false dots (pending the pharmacist's screenshots) show up live too.
