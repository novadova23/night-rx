// PDF export: a printable sheet laid out like the count sheet. iOS turns the print dialog into "Save to Files" as a PDF.
import { exportRows } from './csv.js';

const HEAD = ['Date', 'Time', 'Drug', 'NDC', 'Count', 'User', 'Memo'];

async function dottedPhoto(store, rec, side = 420) {
  const blob = rec.photoKey && await store.getImage(rec.photoKey);
  if (!blob) return null;
  const bmp = await createImageBitmap(blob), s = side / Math.max(bmp.width, bmp.height), c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  const g = c.getContext('2d');
  g.drawImage(bmp, 0, 0, c.width, c.height);
  const kx = c.width / (rec.width || bmp.width), ky = c.height / (rec.height || bmp.height), r = Math.max(3, c.width * 0.012);
  for (const p of rec.pills || []) {
    g.beginPath(); g.arc(p.x * kx, p.y * ky, r, 0, 2 * Math.PI); g.fillStyle = '#1D9E75'; g.fill();
    if (p.doubtful) { g.beginPath(); g.arc(p.x * kx, p.y * ky, r + 3, 0, 2 * Math.PI); g.strokeStyle = '#EF9F27'; g.lineWidth = 2; g.stroke(); }
  }
  return c.toDataURL('image/jpeg', 0.8);
}

/** Build the printable sheet. opts.photos adds each count's dotted photo under the table. */
export async function renderPrintView(records, store, { photos = true, title = 'Count log' } = {}) {
  const root = document.createElement('div');
  root.className = 'print-sheet';
  const h1 = document.createElement('h1'); h1.textContent = `${title} · printed ${new Date().toLocaleString()}`;
  const table = document.createElement('table'), thead = table.createTHead().insertRow(), tbody = table.createTBody();
  for (const hd of HEAD) { const th = document.createElement('th'); th.textContent = hd; thead.append(th); }
  for (const row of exportRows(records)) { const tr = tbody.insertRow(); for (const v of row) tr.insertCell().textContent = v; }
  root.append(h1, table);
  if (photos) {
    const grid = document.createElement('div'); grid.className = 'print-photos';
    const rows = exportRows(records);
    for (let i = 0; i < records.length; i++) {
      let url = null;
      try { url = await dottedPhoto(store, records[i]); } catch { /* skip a photo that will not decode */ }
      if (!url) continue;
      const fig = document.createElement('figure'), img = document.createElement('img'), cap = document.createElement('figcaption');
      img.src = url; img.alt = ''; cap.textContent = `${rows[i][0]} ${rows[i][1]} · ${rows[i][2] || 'Unlabeled'} · ${rows[i][4]}`;
      fig.append(img, cap); grid.append(fig);
    }
    if (grid.children.length) root.append(grid);
  }
  return root;
}

/** Show the sheet in the system print dialog. */
export async function printRecords(records, store, opts) {
  let host = document.getElementById('print-root');
  if (!host) { host = document.createElement('div'); host.id = 'print-root'; document.body.append(host); }
  host.replaceChildren(await renderPrintView(records, store, opts));
  await Promise.all([...host.querySelectorAll('img')].map(i => (i.decode ? i.decode().catch(() => {}) : null)));
  const done = () => { host.replaceChildren(); removeEventListener('afterprint', done); };
  addEventListener('afterprint', done);
  window.print();
}
