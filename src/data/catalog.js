// The pharmacy's own product list (from its count sheet) and NDC matching, all offline.

/** RFC 4180-style CSV parser. Blank lines are dropped. */
export function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some(v => v !== '')) rows.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some(v => v !== '')) rows.push(row);
  return rows;
}

/** Normalise an NDC to 11 digits (5-4-2). Accepts hyphenated 10- or 11-digit forms or bare 11 digits; '' if unusable. */
export function ndc11(ndc) {
  const parts = String(ndc).trim().split('-');
  if (parts.length === 3 && parts.every(p => /^\d+$/.test(p))) {
    const [a, b, c] = parts;
    if (a.length <= 5 && b.length <= 4 && c.length <= 2) return a.padStart(5, '0') + b.padStart(4, '0') + c.padStart(2, '0');
    return '';
  }
  const digits = String(ndc).replace(/\D/g, '');
  return digits.length === 11 ? digits : '';
}

/**
 * Turn parsed CSV rows (first row = headers) into products.
 * @returns {Array<{ndc: string, name: string, strength: string, form: string}>} ndc is 11 digits, no hyphens
 */
export function importCatalog(rows) {
  if (!rows.length) throw new Error('The file is empty.');
  const head = rows[0].map(h => h.trim().toLowerCase());
  const col = (...names) => head.findIndex(h => names.some(n => h.includes(n)));
  const iNdc = col('ndc'), iName = col('drug', 'name', 'description', 'product'), iStr = col('strength'), iForm = col('form');
  if (iNdc < 0) throw new Error('No NDC column found. The first row needs a header containing "NDC".');
  if (iName < 0) throw new Error('No drug name column found. The first row needs a header containing "Drug" or "Name".');
  const out = [];
  for (const r of rows.slice(1)) {
    const ndc = ndc11(r[iNdc] || '');
    if (!ndc) continue;
    out.push({ ndc, name: (r[iName] || '').trim(), strength: iStr >= 0 ? (r[iStr] || '').trim() : '', form: iForm >= 0 ? (r[iForm] || '').trim() : '' });
  }
  return out;
}

/** First catalog product matching any candidate NDC (hyphenated 10-digit forms from a UPC, or any NDC string). */
export function findByNdc(catalog, candidates) {
  const want = new Set(candidates.map(ndc11).filter(Boolean));
  return catalog.find(p => want.has(p.ndc)) || null;
}
