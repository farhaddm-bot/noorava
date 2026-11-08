#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""بررسی dialog ها، دکمه‌های حامی و جریان پرداخت"""
import re, glob

SRC = '/home/z/my-project/download/noor-ehsan-fatemi-site-v1.1.0/index.html'
html = open(SRC, encoding='utf-8').read()

# 1) dialogs in SSR html
print('=== DIALOGS / SHEETS in HTML ===')
for m in re.finditer(r'role="dialog"[^>]*', html):
    print('  dialog at', m.start(), m.group(0)[:160])

# 2) hero buttons
print('\n=== HERO (id=home) BUTTONS/LINKS ===')
h0, h1 = html.find('id="home"'), html.find('id="cases"')
hero = html[h0:h1]
for m in re.finditer(r'<(?:a|button)[^>]*>(?:(?!</a>|</button>).)*?</(?:a|button)>', hero, re.S):
    frag = m.group(0)
    txt = re.sub(r'<[^>]+>', ' ', frag)
    txt = re.sub(r'\s+', ' ', txt).strip()
    href = re.search(r'href="([^"]*)"', frag)
    if txt:
        print(f'   [{frag[:9]}] href={href.group(1) if href else "-"} | {txt[:70]}')

# 3) صدقه context
print('\n=== صدقه CONTEXT ===')
i = html.find('صدقه')
print(re.sub(r'<[^>]+>', ' ', html[i-400:i+400]))

# 4) topbar "حامی شو" behavior: search chunks
print('\n=== CHUNK SEARCH ===')
for f in glob.glob('/home/z/my-project/download/noor-ehsan-fatemi-site-v1.1.0/_next/static/chunks/*.js'):
    js = open(f, encoding='utf-8', errors='ignore').read()
    hits = []
    for kw in ['کارت به کارت', 'شماره کارت', 'درگاه', 'zarinpal', 'Zarinpal', 'حامی شو', 'کد پیگیری', 'واریز', 'SHA', 'IR۰', 'پیامک']:
        n = js.count(kw)
        if n: hits.append(f'{kw}:{n}')
    if hits:
        print(f'  {f.split("/")[-1]}: {", ".join(hits)}')
