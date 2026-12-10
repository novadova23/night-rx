// Creatinine clearance (Cockcroft-Gault), laid out like the GlobalRPh adult calculator: actual, ideal and
// adjusted weight side by side with a suggested weight. Arithmetic only; the pharmacist makes the call.

export const toKg = (w, unit) => (unit === 'lb' ? w / 2.20462 : w);
export const toIn = (h, unit) => (unit === 'cm' ? h / 2.54 : h);
export const toMgDl = (scr, unit) => (unit === 'umol' ? scr / 88.4 : scr);

const ADJ_FACTOR = 0.4;        // AdjBW = IBW + 0.4 (ABW - IBW)
const IBW_LIMIT = 1.2;         // above 120% of ideal weight, adjusted weight is suggested

/**
 * @param {{age:number, sex:'M'|'F', heightIn:number, weightKg:number, scr:number, cap?:number, roundScr?:number}} p
 *   scr in mg/dL; cap 125/150 limits each result; roundScr raises a lower SCr to this value (off when absent)
 * @returns {null | {ibw:number, adjbw:number, bmi:number, scrUsed:number, actual:{kg,crcl}, ideal:{kg,crcl}, adjusted:{kg,crcl}, suggest:'actual'|'ideal'|'adjusted', notes:string[]}}
 */
export function crcl({ age, sex, heightIn, weightKg, scr, cap, roundScr }) {
  if (!(age > 0 && heightIn > 0 && weightKg > 0 && scr > 0) || (sex !== 'M' && sex !== 'F')) return null;
  const notes = [];
  let ibw = (sex === 'M' ? 50 : 45.5) + 2.3 * (heightIn - 60);
  if (heightIn < 60) notes.push('Under 5 feet tall: the ideal-weight formula is less reliable here.');
  ibw = Math.max(ibw, 1);
  const adjbw = ibw + ADJ_FACTOR * (weightKg - ibw);
  const scrUsed = roundScr && scr < roundScr ? roundScr : scr;
  if (scrUsed !== scr) notes.push(`SCr ${+scr.toFixed(2)} rounded up to ${roundScr} as set.`);
  if (scr > 20) notes.push('A creatinine this high looks like µmol/L entered as mg/dL. Check the unit.');
  if (scr < 0.2) notes.push('A creatinine this low looks like a mg/dL value entered with the unit set to µmol/L. Check the unit.');
  if (heightIn > 90 || heightIn < 48) notes.push('Check the height and its unit (inches or cm).');
  if (age > 120) notes.push('Check the age.');
  const one = kg => {
    let v = ((140 - age) * kg) / (72 * scrUsed) * (sex === 'F' ? 0.85 : 1);
    v = Math.max(0, v);
    const capped = !!(cap && v > cap);
    if (capped) v = cap;
    return { kg, crcl: v, capped };
  };
  const below = weightKg < ibw;               // below ideal weight, actual weight is used for every result
  const suggest = below ? 'actual' : weightKg <= IBW_LIMIT * ibw + 1e-9 ? 'ideal' : 'adjusted';
  const m = heightIn * 0.0254;
  const res = { actual: one(weightKg), ideal: one(below ? weightKg : ibw), adjusted: one(below ? weightKg : adjbw) };
  if (Object.values(res).some(r => r.capped)) notes.push(`Results above ${cap} mL/min are capped at ${cap}.`);
  if (below) notes.push('Actual weight is below ideal weight, so all three results use actual weight.');
  return {
    ibw, adjbw: below ? weightKg : adjbw, bmi: weightKg / (m * m), scrUsed,
    ...res,
    suggest, notes,
  };
}
