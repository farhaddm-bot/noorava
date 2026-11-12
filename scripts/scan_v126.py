#!/usr/bin/env python3
"""v1.2.6 scan: locate the 4 targets across static site, app source, and DB."""
import re, sqlite3, sys, glob, os

BASE = '/home/z/my-project'
PATTERNS = {
    'T1 پروانه/طلایی': r'پروانه|طلایی',
    'T2 کدپستی': r'کد\s*پست|کدپست',
    'T3 مدجو': r'مدج(?!و)|مدجو',
    'T3b سهم': r'سهم',
    'T4 یورو': r'یورو|يورو|EUR|€',
}

def scan_text_files():
    files = []
    for pat in ['public/site/index.html', 'public/site/custom/*.js', 'public/site/custom/*.css',
                'public/site/_next/static/chunks/*.js']:
        files += glob.glob(os.path.join(BASE, pat))
    src_files = []
    for root in ['src', 'scripts']:
        for dirpath, _, names in os.walk(os.path.join(BASE, root)):
            for n in names:
                if n.endswith(('.ts', '.tsx', '.js', '.py', '.json')):
                    src_files.append(os.path.join(dirpath, n))
    for label, rx in PATTERNS.items():
        print(f'\n=== {label} ===')
        cre = re.compile(rx)
        for f in files + src_files:
            try:
                txt = open(f, encoding='utf-8', errors='replace').read()
            except Exception:
                continue
            for m in cre.finditer(txt):
                a, b = max(0, m.start()-90), min(len(txt), m.end()+90)
                ctx = txt[a:b].replace('\n', '⏎')
                print(f'  [{os.path.relpath(f, BASE)}] …{ctx}…')

def scan_db():
    dbp = os.path.join(BASE, 'db/custom.db')
    if not os.path.exists(dbp):
        print('\n=== DB: custom.db NOT FOUND ===')
        return
    con = sqlite3.connect(dbp)
    cur = con.cursor()
    tables = [r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table'")]
    print(f'\n=== DB tables ({len(tables)}) ===')
    faq_like = [t for t in tables if any(k in t.lower() for k in ['faq', 'question', 'help', 'price', 'cost', 'campaign', 'content', 'setting'])]
    print('FAQ/price-like tables:', faq_like)
    for label, rx in PATTERNS.items():
        cre = re.compile(rx)
        hits = 0
        for t in tables:
            cols = [c[1] for c in cur.execute(f'PRAGMA table_info("{t}")')]
            text_cols = [c for c in cols]
            if not text_cols:
                continue
            try:
                rows = cur.execute(f'SELECT * FROM "{t}"').fetchall()
            except Exception:
                continue
            for row in rows:
                for ci, val in enumerate(row):
                    if isinstance(val, str):
                        for m in cre.finditer(val):
                            a, b = max(0, m.start()-70), min(len(val), m.end()+70)
                            print(f'  [{label} db:{t}.{cols[ci]}] …{val[a:b]}…')
                            hits += 1
                            if hits > 40:
                                return
        print(f'  ({label}: {hits} hits in DB)')

if __name__ == '__main__':
    scan_text_files()
    scan_db()
    print('\nDONE')
