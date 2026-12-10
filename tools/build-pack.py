#!/usr/bin/env python3
"""Build the private Night Rx setup file (count books, contacts, reference material).

The output contains pharmacy-internal material: it is written OUTSIDE the repository and is never committed.
Usage: python3 tools/build-pack.py SOURCE_DIR OUT_FILE
SOURCE_DIR holds count-books.xlsx, stability-guide.xlsx, the reference PDFs/images and manual.json
(contacts, vancomycin tables, cross-reactivity matrix and document list).
"""
import base64, io, json, os, subprocess, sys, tempfile, datetime, warnings
warnings.filterwarnings('ignore')
import openpyxl
from PIL import Image

src, out = sys.argv[1], sys.argv[2]
if os.path.abspath(out).startswith(os.path.abspath(os.path.dirname(__file__) + '/..')):
    sys.exit('Refusing to write the setup file inside the repository.')
manual = json.load(open(os.path.join(src, 'manual.json')))
S = lambda v: '' if v is None else str(v).strip()

# count books: one sheet per book, in workbook order
catalog = []
for ws in openpyxl.load_workbook(os.path.join(src, 'count-books.xlsx'), data_only=True):
    line = 0
    for r in ws.iter_rows(min_row=2, values_only=True):
        name, ndc = S(r[0]), S(r[1]).replace('-', '')
        if name and len(ndc) == 11 and ndc.isdigit():
            line += 1
            catalog.append({'book': ws.title, 'line': line, 'name': ' '.join(name.split()), 'ndc': ndc})

# reconstitution chart from the stability guide
REF = {}
rows = []
ws = openpyxl.load_workbook(os.path.join(src, 'stability-guide.xlsx'), data_only=True).active
for r in ws.iter_rows(min_row=2, values_only=True):
    r = list(r[:13]) + [None] * (13 - len(r[:13]))
    if not r[0] and r[12] and ' - ' in S(r[12]) and S(r[12]).split(' - ')[0].isdigit():
        k, v = S(r[12]).split(' - ', 1); REF[k] = v
        continue
    if not r[0] or sum(1 for c in r if S(c)) < 4: continue
    rows.append({'drug': ' '.join(S(r[0]).split()), 'strength': S(r[1]), 'recon': S(r[2]), 'diluent': S(r[3]), 'volume': S(r[4]), 'prep': S(r[5]),
                 'risk': S(r[6]), 'roomTemp': S(r[7]), 'fridge': S(r[8]), 'rate': S(r[9]), 'time': S(r[10]), 'refNo': S(r[11]), 'comments': ' '.join(S(r[12]).split())})
for row in rows:
    row['reference'] = '; '.join(REF.get(k.strip(), k.strip()) for k in row.pop('refNo').replace(',', ' ').split()) if row.get('refNo') else ''
recon = {**manual['recon'], 'rows': rows}

# vancomycin tables
mv = manual['vanc']
vanc = {k: mv[k] for k in ('source', 'year', 'loading', 'notes', 'hdText', 'adjust')}
vanc['goals'] = {g: {'weights': mv['weights'], 'maxWeight': mv['maxWeight'], 'bands': mv['bands'], 'cells': cells} for g, cells in mv['cells'].items()}

def jpeg_data_url(img, width):
    img = img.convert('RGB')
    if img.width > width: img = img.resize((width, round(img.height * width / img.width)), Image.LANCZOS)
    b = io.BytesIO(); img.save(b, 'JPEG', quality=72)
    return 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode()

docs = []
for d in manual['docs']:
    f = os.path.join(src, d['file']); w = d.get('width', 1200); pages = []
    if f.endswith('.pdf'):
        with tempfile.TemporaryDirectory() as t:
            subprocess.run(['pdftoppm', '-r', '200', '-png', f, os.path.join(t, 'p')], check=True)
            for name in sorted(os.listdir(t), key=lambda n: int(n.split('-')[-1].split('.')[0])):
                pages.append(jpeg_data_url(Image.open(os.path.join(t, name)), w))
    else:
        pages.append(jpeg_data_url(Image.open(f), d.get('width', 1400)))
    docs.append({'id': d['id'], 'title': d['title'], 'source': d['source'], 'year': d['year'], 'pages': pages, 'index': d.get('index', {})})

pack = {'format': 'night-rx-pack', 'version': 1, 'built': datetime.date.today().isoformat(), 'catalog': catalog, 'contacts': manual['contacts'],
        'recon': recon, 'vanc': vanc, 'xreact': manual['xreact'], 'docs': docs}
json.dump(pack, open(out, 'w'), ensure_ascii=False, separators=(',', ':'))
print(f'{out}: {len(catalog)} book lines, {len(manual["contacts"])} contacts, {len(rows)} recon rows, {len(docs)} docs, {os.path.getsize(out) / 1e6:.1f} MB')
