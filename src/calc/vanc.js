// Vancomycin helpers built on the pharmacy's reference protocol (loaded from the setup file).
// They look things up in the protocol's own tables; they never invent a dose outside them.

const H = 3600000;

/** Trough 30 minutes before the 4th dose; repeat 3 days later if at goal (per the protocol). Times in ms. */
export function troughTimes(firstDoseMs, intervalHours) {
  // wall-clock arithmetic, so a daylight-saving change between doses does not shift the schedule
  const at = (ms, hours, minutes = 0) => { const d = new Date(ms); d.setHours(d.getHours() + hours, d.getMinutes() + minutes); return d.getTime(); };
  const fourthDose = at(firstDoseMs, 3 * intervalHours);
  const trough = at(fourthDose, 0, -30);
  return { fourthDose, trough, repeat: at(trough, 72) };
}

/**
 * The protocol's maintenance cell for weight and CrCl, or its alternative text when outside the table.
 * @returns {{dose: string|null, row?: number, band?: number[], note?: string}}
 */
export function nomogramCell(vanc, goal, weightKg, crcl) {
  const t = vanc.goals[goal], n = vanc.notes || {};
  if (!t) return { dose: null, note: 'No table for this goal in the setup file.' };
  const notes = [];                                       // every protocol note that applies, not just the first
  if (weightKg < t.weights[0]) notes.push(n.lowWeight || 'Below the table: see the protocol.');
  if (weightKg > (t.maxWeight || t.weights[t.weights.length - 1])) notes.push(n.highWeight || 'Above the table: see the protocol.');
  const b = t.bands.findIndex(([lo, hi]) => crcl >= lo && crcl < hi + 1);
  if (b < 0) notes.push(crcl < t.bands[0][0] ? (n.lowCrcl || 'Below the table: see the protocol.') : 'Outside the table: see the protocol.');
  if (notes.length) return { dose: null, note: notes.join(' ') };
  let r = 0;
  for (let i = 0; i < t.weights.length; i++) if (weightKg >= t.weights[i]) r = i;
  return { dose: t.cells[r][b], row: t.weights[r], band: t.bands[b] };
}

/**
 * The protocol's adjustment rows for a measured trough (mcg/mL). The protocol's ranges share endpoints
 * (15-20, 20-25), so a trough exactly on one returns both rows; a row marked minExclusive (">30") excludes it.
 */
export function adjustRows(vanc, trough) {
  return vanc.adjust.filter(a => (a.minExclusive ? trough > a.min : trough >= a.min) && trough <= a.max);
}

/** The protocol's loading-dose band for actual weight, or null. */
export function loadingDose(vanc, weightKg) {
  const L = vanc.loading || [];
  return L.find((l, i) => weightKg >= l.min && (i + 1 < L.length ? weightKg < L[i + 1].min : weightKg <= l.max)) || null;
}
