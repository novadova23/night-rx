// Vancomycin helpers built on the pharmacy's reference protocol (loaded from the setup file).
// They look things up in the protocol's own tables; they never invent a dose outside them.

const H = 3600000;

/** Trough 30 minutes before the 4th dose; repeat 3 days later if at goal (per the protocol). Times in ms. */
export function troughTimes(firstDoseMs, intervalHours) {
  const fourthDose = firstDoseMs + 3 * intervalHours * H;
  const trough = fourthDose - 30 * 60000;
  return { fourthDose, trough, repeat: trough + 72 * H };
}

/**
 * The protocol's maintenance cell for weight and CrCl, or its alternative text when outside the table.
 * @returns {{dose: string|null, row?: number, band?: number[], note?: string}}
 */
export function nomogramCell(vanc, goal, weightKg, crcl) {
  const t = vanc.goals[goal], n = vanc.notes || {};
  if (!t) return { dose: null, note: 'No table for this goal in the setup file.' };
  if (weightKg < t.weights[0]) return { dose: null, note: n.lowWeight || 'Below the table: see the protocol.' };
  if (weightKg > (t.maxWeight || t.weights[t.weights.length - 1])) return { dose: null, note: n.highWeight || 'Above the table: see the protocol.' };
  const b = t.bands.findIndex(([lo, hi]) => crcl >= lo && crcl < hi + 1);
  if (b < 0) return { dose: null, note: crcl < t.bands[0][0] ? (n.lowCrcl || 'Below the table: see the protocol.') : 'Outside the table: see the protocol.' };
  let r = 0;
  for (let i = 0; i < t.weights.length; i++) if (weightKg >= t.weights[i]) r = i;
  return { dose: t.cells[r][b], row: t.weights[r], band: t.bands[b] };
}

/** The protocol's adjustment row for a measured trough (mcg/mL), or null outside its rows. */
export function adjustRow(vanc, trough) {
  return vanc.adjust.find(a => trough >= a.min && trough < a.max) || null;
}

/** The protocol's loading-dose band for actual weight, or null. */
export function loadingDose(vanc, weightKg) {
  return (vanc.loading || []).find(l => weightKg >= l.min && weightKg <= l.max) || null;
}
