// Spreadsheet export, laid out like the pharmacy's printed count sheet.
const pad = n => String(n).padStart(2, '0');
const date = ts => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const time = ts => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const ndcText = n => (n && /^\d{11}$/.test(n) ? `${n.slice(0, 5)}-${n.slice(5, 9)}-${n.slice(9)}` : '');

function cell(v) {
  let s = String(v ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;                    // never let a memo run as a spreadsheet formula
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

export const drugLabel = r => (r.product ? `${r.product.name} ${r.product.strength || ''}`.trim() : '');

/** One row per record: Date, Time, Drug, NDC, Count, User, Memo. */
export function exportRows(records) {
  return records.map(r => [date(r.ts), time(r.ts), drugLabel(r), ndcText(r.ndc), r.count, r.user || '', [r.memo, r.forced ? `(counted from a ${r.forced} photo)` : ''].filter(Boolean).join(' ')]);
}

export function countsToCsv(records) {
  return ['Date,Time,Drug,NDC,Count,User,Memo', ...exportRows(records).map(row => row.map(cell).join(','))].join('\r\n') + '\r\n';
}

/** Map of record id -> previous count, for counts that differ by more than 10% from the previous count of the same drug. */
export function flagChanges(records) {
  const byDrug = new Map(), out = new Map();
  for (const r of records) if (r.ndc) { if (!byDrug.has(r.ndc)) byDrug.set(r.ndc, []); byDrug.get(r.ndc).push(r); }
  for (const list of byDrug.values()) {
    list.sort((a, b) => a.ts - b.ts);
    for (let i = 1; i < list.length; i++) { const prev = list[i - 1].count, cur = list[i].count; if (Math.abs(cur - prev) > 0.1 * Math.max(prev, 1)) out.set(list[i].id, prev); }
  }
  return out;
}

/**
 * Count-book export: every line of every book in book order with its latest count (blank if not counted),
 * then counted drugs that are in no book. Header: Book,Line,Medication,NDC,Count,Date,Time,User,Memo.
 */
export function countsToBookCsv(records, catalog) {
  const latest = new Map();
  for (const r of records) if (r.ndc && (!latest.has(r.ndc) || latest.get(r.ndc).ts < r.ts)) latest.set(r.ndc, r);
  const rows = [], inBook = new Set();
  const tail = r => (r ? [r.count, date(r.ts), time(r.ts), r.user || '', [r.memo, r.forced ? `(counted from a ${r.forced} photo)` : ''].filter(Boolean).join(' ')] : ['', '', '', '', '']);
  for (const p of catalog) {
    if (!p.book) continue;
    inBook.add(p.ndc);
    rows.push([p.book, p.line, p.name, ndcText(p.ndc), ...tail(latest.get(p.ndc))]);
  }
  const outside = [...latest].filter(([ndc]) => !inBook.has(ndc)).sort((a, b) => drugLabel(a[1]).localeCompare(drugLabel(b[1])));
  for (const [ndc, r] of outside) rows.push(['(not in a count book)', '', drugLabel(r), ndcText(ndc), ...tail(r)]);
  for (const r of records.filter(x => !x.ndc).sort((a, b) => a.ts - b.ts)) rows.push(['(no drug chosen)', '', '', '', ...tail(r)]);
  return ['Book,Line,Medication,NDC,Count,Date,Time,User,Memo', ...rows.map(row => row.map(cell).join(','))].join('\r\n') + '\r\n';
}
