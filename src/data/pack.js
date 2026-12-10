// The private setup file: count books, contacts and reference material that must not live on the public site.
// It is loaded once in Settings and kept only on the phone.

export const PACK_FORMAT = 'night-rx-pack', PACK_VERSION = 1;

const isStr = v => typeof v === 'string';
const fail = error => ({ ok: false, error });

/**
 * Check a parsed setup file. Missing parts become empty; malformed parts are refused, naming the part.
 * @returns {{ok: true, pack: object} | {ok: false, error: string}}
 */
export function validatePack(p) {
  if (!p || typeof p !== 'object' || p.format !== PACK_FORMAT) return fail('This is not a Night Rx setup file.');
  if (typeof p.version !== 'number' || p.version > PACK_VERSION) return fail('This setup file is for a newer version of Night Rx. Update the app, then load it again.');
  const pack = { format: PACK_FORMAT, version: p.version, built: isStr(p.built) ? p.built : '', catalog: [], contacts: [], recon: null, vanc: null, xreact: null, docs: [] };

  if (p.catalog !== undefined) {
    if (!Array.isArray(p.catalog) || !p.catalog.every(r => r && isStr(r.name) && /^\d{11}$/.test(r.ndc || ''))) return fail('The count books in this setup file are damaged (each line needs a name and an 11-digit NDC).');
    pack.catalog = p.catalog.map((r, i) => ({ book: isStr(r.book) ? r.book : '', line: Number.isFinite(r.line) ? r.line : i + 1, name: r.name.trim(), ndc: r.ndc, strength: '', form: '' }));
  }
  if (p.contacts !== undefined) {
    if (!Array.isArray(p.contacts) || !p.contacts.every(c => c && isStr(c.label) && isStr(c.number))) return fail('The contacts in this setup file are damaged.');
    pack.contacts = p.contacts.map(c => ({ label: c.label, number: c.number, kind: c.kind === 'fax' ? 'fax' : 'phone' }));
  }
  if (p.recon != null) {
    if (!Array.isArray(p.recon.rows) || !p.recon.rows.every(r => r && isStr(r.drug))) return fail('The reconstitution chart in this setup file is damaged.');
    pack.recon = p.recon;
  }
  if (p.vanc != null) {
    const g = p.vanc.goals;
    const okGoal = t => t && Array.isArray(t.weights) && Array.isArray(t.bands) && Array.isArray(t.cells) && t.cells.length === t.weights.length && t.cells.every(row => Array.isArray(row) && row.length === t.bands.length);
    if (!g || typeof g !== 'object' || !Object.values(g).every(okGoal) || !Array.isArray(p.vanc.adjust)) return fail('The vancomycin tables in this setup file are damaged.');
    pack.vanc = p.vanc;
  }
  if (p.xreact != null) {
    const x = p.xreact;
    if (!Array.isArray(x.drugs) || !Array.isArray(x.m) || x.m.length !== x.drugs.length || !x.m.every(row => Array.isArray(row) && row.length === x.drugs.length)) return fail('The cross-reactivity chart in this setup file is damaged.');
    pack.xreact = x;
  }
  if (p.docs !== undefined) {
    if (!Array.isArray(p.docs) || !p.docs.every(d => d && isStr(d.id) && isStr(d.title) && Array.isArray(d.pages) && d.pages.every(isStr))) return fail('The reference documents in this setup file are damaged.');
    pack.docs = p.docs;
  }
  return { ok: true, pack };
}

/** One-line summary for the Settings screen. */
export function describePack(pack) {
  const parts = [];
  if (pack.catalog.length) parts.push(`${pack.catalog.length} count-book lines`);
  if (pack.contacts.length) parts.push(`${pack.contacts.length} contacts`);
  if (pack.recon) parts.push(`${pack.recon.rows.length} reconstitution rows`);
  if (pack.vanc) parts.push('vancomycin tables');
  if (pack.xreact) parts.push('cross-reactivity chart');
  if (pack.docs.length) parts.push(`${pack.docs.length} reference documents`);
  return parts.join(', ') || 'nothing';
}
