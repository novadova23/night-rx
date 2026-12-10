// IV preparation arithmetic: what to draw up, what the bag ends up as, and how fast it runs.

/**
 * @param {{dose:number, vialConc:number, bagVolume?:number, minutes?:number, rate?:number, includeDrugVolume?:boolean}} p
 *   dose and vialConc in the same unit (e.g. mg and mg/mL); bagVolume mL; rate mL/hr
 *   includeDrugVolume (default true): the drawn volume is added to the bag volume
 * @returns {null | {drawMl:number, totalMl:number|null, finalConc:number|null, rateMlHr:number|null, minutes:number|null}}
 */
export function ivPrep({ dose, vialConc, bagVolume, minutes, rate, includeDrugVolume = true }) {
  if (!(dose > 0 && vialConc > 0)) return null;
  const drawMl = dose / vialConc;
  const totalMl = bagVolume > 0 ? bagVolume + (includeDrugVolume ? drawMl : 0) : null;
  const finalConc = totalMl ? dose / totalMl : null;
  let rateMlHr = null, mins = null;
  if (totalMl && minutes > 0) { mins = minutes; rateMlHr = totalMl / (minutes / 60); }
  else if (totalMl && rate > 0) { rateMlHr = rate; mins = (totalMl / rate) * 60; }
  return { drawMl, totalMl, finalConc, rateMlHr, minutes: mins };
}
