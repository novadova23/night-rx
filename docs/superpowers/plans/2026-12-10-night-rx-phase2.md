# Night Rx Phase 2 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. Steps use checkbox syntax.

**Goal:** Offline IV calculators, reference look-ups, contacts and count-book ordering, with private data loaded from a setup file.
**Architecture:** Pure calculation modules under `src/calc/` (node-tested), a pack module `src/data/pack.js` that validates and stores the setup file, screens under `src/ui/`, a local-only builder `tools/build-pack.py` that reads sources from outside the repo.
**Tech Stack:** vanilla ES modules, node:test, playwright UI tests (existing harness).
**Spec:** docs/superpowers/specs/2026-12-10-night-rx-phase2-design.md

## Global Constraints
- No private data in the repo: no stability rows, PDFs, NDC lists or phone numbers in any committed file (tests use made-up fixtures).
- Every reference screen carries "Reference only — verify in Clinical Pharmacology" and the source + year.
- Works offline; rerun `node tools/build-sw.mjs` after file changes.
- IBW men 50 kg, women 45.5 kg, + 2.3 kg/inch over 60 in; AdjBW = IBW + 0.4(ABW − IBW); suggestion thresholds ABW < IBW → actual, ≤ 1.2 IBW → IBW, else AdjBW.

## Review Focus
1. Height under 60 in (IBW formula goes below base) — show a note, never a negative weight.
2. SCr in µmol/L entered as mg/dL (e.g. 88) — flag implausible values (> 20 mg/dL).
3. A setup file that is wrong/old/partial — refuse with a clear message, keep the previous pack.
4. Vancomycin weights outside 50–120 kg or CrCl < 30 / HD — nomogram cell absent → show the protocol's alternative text, not a nearest cell.
5. Count records whose NDC is not in any book — still exported, after the books.

### Task 1: Pack format and storage
Files: `src/data/pack.js`, `src/data/store.js`, `tests/pack.test.mjs`
Produces: `validatePack(obj) -> {ok, error?, pack?}`; pack = `{format:'night-rx-pack', version:1, built, catalog:[{book, line, name, ndc}], contacts:[{label, number, kind}], recon:{source, rows:[{drug,strength,recon,diluent,volume,prep,risk,roomTemp,fridge,rate,time,comments}]}, vanc:{source, goals:{'10-20':{weights:[...],bands:[...],cells:[[...]]}, '15-20':...}, hd:{...}, adjust:[...]}, xreact:{source, drugs:[...], m:[[...]]}, docs:[{id,title,source,year,pages:[dataURL], index?:{drug:page}}]}`; store `putPack/getPack` (kv 'pack', images for doc pages).
Tests: valid minimal pack accepted; wrong format/version refused; missing parts allowed (partial pack); `getPack` round-trip in MemoryStore.

### Task 2: Settings — load setup file
Files: `src/ui/settings.js`, `tests/ui/phase2.ui.mjs`
Test: choosing a made-up pack file shows "Setup loaded: N products, M contacts…"; a bad file shows the reason and keeps the old pack; catalog from pack replaces CSV catalog.

### Task 3: Count books order in log and export
Files: `src/export/csv.js`, `src/ui/log.js`, `tests/export.test.mjs`
Produces: `bookOrder(records, catalog) -> records` and `countsToBookCsv(records, catalog)` header `Book,Line,Medication,NDC,Count,Date,Time,User,Memo` — latest count per NDC, books in pack order, unknown NDCs after.

### Task 4: CrCl calculator
Files: `src/calc/crcl.js`, `src/ui/crcl.js`, `tests/crcl.test.mjs`
Produces: `crcl({age, sex, heightIn, weightKg, scr, cap, roundScr}) -> {ibw, adjbw, bmi, tbw:{crcl}, ibw:{crcl}, adj:{crcl}, suggest:'actual'|'ideal'|'adjusted', notes:[]}`; `toKg`, `toIn`, `toMgDl`.
Tests: male 70 y, 70 in, 80 kg, SCr 1.0 → IBW 73.0, CrCl actual 77.8, ideal 71.0, adj 73.0 (adj=IBW+0.4·7=75.8 → 73.7); low SCr rounding; cap; height < 60 note; ABW < IBW suggests actual; implausible SCr note.

### Task 5: IV prep check
Files: `src/calc/ivprep.js`, `src/ui/ivprep.js`, `tests/ivprep.test.mjs`
Produces: `ivPrep({dose, doseUnit, vialConc, bagVolume, minutes, rate})`.

### Task 6: Vancomycin helper
Files: `src/calc/vanc.js`, `src/ui/vanc.js`, `tests/vanc.test.mjs`
Produces: `troughTimes(firstDose, intervalH)`, `nomogramCell(vanc, goal, weightKg, crcl)`, `adjustRow(vanc, trough, goal)`.

### Task 7: Reference screens
Files: `src/ui/recon.js`, `src/ui/renal.js`, `src/ui/xreact.js`, `src/ui/doc.js`, `src/ui/contacts.js`, `src/ui/iv.js` (hub), `src/ui/home.js`, `src/app.js`
Tests (UI): with a made-up pack — recon search finds a drug; cross-react shows AVOID for a pair; contacts tap-to-call link; reference screens without a pack point to Settings.

### Task 8: Builder (local only) and delivery
Files: `tools/build-pack.py` (reads `/home/claude/phase2-src`, writes outside the repo), `.gitignore` `*.nrxpack.json`.
Transcriptions (vanc nomogram, cross-reactivity) are checked by a second independent pass.
