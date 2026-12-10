# Night Rx — Phase 2 design (IV tools, references, contacts, count books)

Approved in chat with the pharmacist, 2026-12-09/10.

## Intent
Give the overnight pharmacist offline math helpers and his reference material on his phone. The app does
arithmetic and shows what the references say; it never makes the dosing call. Clinical Pharmacology
(online) stays his source of truth.

## Goals
- CrCl calculator modelled on the GlobalRPh adult CrCl calculator: age, sex, height (in/cm), weight (kg/lb),
  SCr (mg/dL or µmol/L), "SCr stable?" (warn when not), optional cap 125/150 mL/min. Cockcroft-Gault with
  actual, ideal and adjusted weight side by side; IBW men 50 + 2.3/in over 60, women 45.5 + 2.3/in;
  AdjBW = IBW + 0.4 (ABW − IBW). Suggested weight: actual if ABW < IBW; IBW if ABW ≤ 120% IBW; AdjBW above.
  Optional (off by default) "round low SCr up to 0.8 / 1.0".
- IV prep check: volume to draw, final concentration, rate (mL/hr) ↔ infusion time.
- Vancomycin helper: trough timing (30 min before 4th dose) and next-level dates; the UHS 2018 nomogram cell
  for weight × CrCl × goal, and the trough adjustment rows — shown as reference with source and year.
- Reconstitution chart: the OCR Standard IV Compounding stability guide, searchable by drug.
- Renal dosing reference: pick a drug → the Stanford 2013 page for it, with the patient's CrCl band named;
  aminoglycosides → Stony Brook 2015 pages. Every reference screen says "Reference only — verify in
  Clinical Pharmacology".
- β-lactam cross-reactivity: pick two drugs → avoid / caution / no shared side chain (Northwestern chart).
- Contacts: pharmacy phone/fax numbers, editable on the phone; tap to call.
- Clinical Pharmacology button (opens the site; editable link).
- Count books: the five COUNT_BOOKS sheets become the product catalog with book and line order; the
  count log and CSV export follow book order with a count column.

## Non-goals
- No dosing recommendations of the app's own. No AUC dosing. No patient identifiers stored.

## Constraint: private data stays off the public site
The GitHub Pages site is public. The stability guide (company internal), the reference PDFs, the count
books and the phone numbers never go in the repository. They travel in one private **setup file**
(`night-rx-setup.json`) sent to the pharmacist, loaded once in Settings, stored only in IndexedDB.
The repository holds code, the pack format, and a builder script that reads the source files from
outside the repo. Reference screens show "Load your setup file in Settings" until a pack is loaded.

## Approaches considered
1. Bake data into the app — simplest, but publishes internal documents. Rejected.
2. Private GitHub repo + Pages — needs a paid plan; still a hosted copy. Not chosen.
3. **Setup file loaded on the phone (chosen)** — data never leaves his phone after delivery; updates by a new file.

## Left to the builder
Screen layouts in the existing Night-shift style; how PDF pages are rasterised; transcription checks.
