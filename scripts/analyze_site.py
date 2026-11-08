#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""تحلیل ساختار index.html سایت خیریه — استخراج سکشن‌ها، منو، فوتر، اطلاعات تماس و پرداخت"""
import re, sys

SRC = '/home/z/my-project/download/noor-ehsan-fatemi-site-v1.1.0/index.html'
html = open(SRC, encoding='utf-8').read()

print('=== FILE LINES:', html.count('\n') + 1, ' CHARS:', len(html))

# 1) All section tags with id/class
print('\n=== SECTIONS ===')
for m in re.finditer(r'<section([^>]*)>', html):
    attrs = m.group(1)
    sid = re.search(r'id="([^"]+)"', attrs)
    cls = re.search(r'class="([^"]{0,120})', attrs)
    print(f'  pos={m.start():7d} id={sid.group(1) if sid else "-"}  class={cls.group(1) if cls else "-"}')

# 2) Headings h1/h2 to understand page flow
print('\n=== H2 HEADINGS (order) ===')
for m in re.finditer(r'<h2[^>]*>(.{0,160}?)</h2>', html, re.S):
    txt = re.sub(r'<[^>]+>', '', m.group(1)).strip().replace('\n', ' ')
    print(f'  pos={m.start():7d}  {txt[:100]}')

# 3) header/nav area
print('\n=== HEADER/NAV ===')
hm = re.search(r'<header[^>]*>', html)
print('  <header> at', hm.start() if hm else None)
for m in re.finditer(r'<nav[^>]*>', html):
    print('  <nav> at', m.start(), m.group(0)[:120])
# nav links (first 40)
hdr_end = html.find('</header>')
if hdr_end == -1: hdr_end = 60000
for m in re.finditer(r'<a\s([^>]{0,200}?)>(.{0,80}?)</a>', html[:hdr_end + 4000], re.S):
    txt = re.sub(r'<[^>]+>', '', m.group(2)).strip()
    href = re.search(r'href="([^"]+)"', m.group(1))
    print(f'   A href={href.group(1) if href else "-"}  | {txt[:60]}')

# 4) footer
print('\n=== FOOTER ===')
fm = re.search(r'<footer[^>]*>', html)
print('  <footer> at', fm.start() if fm else None)
if fm:
    fend = html.find('</footer>', fm.start())
    ft = html[fm.start():fend]
    ft_txt = re.sub(r'<[^>]+>', ' ', ft)
    ft_txt = re.sub(r'\s+', ' ', ft_txt)
    print('  FOOTER TEXT (first 1200):', ft_txt[:1200])

# 5) contact / phone
print('\n=== PHONES / TEL LINKS ===')
for m in set(re.finditer(r'(?:tel:|href="tel)[^"\']*', html)):
    pass
for pat in [r'tel:[^"\']+', r'0\d{10}', r'۰۹\d{9}', r'09\d{9}', r'wa\.me[^"\']*', r'api\.whatsapp[^"\']*']:
    found = set(x.group(0)[:60] for x in re.finditer(pat, html))
    if found: print(f'  {pat}:', sorted(found)[:8])

# 6) payment / card numbers
print('\n=== PAYMENT TRACES ===')
for pat in [r'شماره کارت', r'کارت به کارت', r'zarinpal', r'idpay', r'زرین‌پال', r'زرین پال', r'gateway', r'درگاه', r'SHEBA|شبا', r'IR\d{2,4}[ -]?\d{4}', r'\d{4}[ -]\d{4}[ -]\d{4}[ -]\d{4}']:
    found = set()
    for x in re.finditer(pat, html):
        found.add(x.group(0)[:70])
    if found: print(f'  {pat}: {sorted(found)[:6]}')

# 7) donate/help section keywords
print('\n=== KEYWORD POSITIONS ===')
for kw in ['کمک مالی', 'اهدای کمک', 'حمایت مالی', 'پرداخت', 'کمک نقدی', 'محصولات', 'فروشگاه', 'پرونده', 'نظرات', 'سوالات', 'تماس', 'درباره', 'گزارش', 'قلک', 'صدقه', 'فطریه', 'داوطلب', 'تخصص']:
    positions = [m.start() for m in re.finditer(kw, html)][:6]
    print(f'  {kw}: {positions}')

# 8) id attributes (anchors)
print('\n=== ALL IDS ===')
ids = re.findall(r'id="([^"]+)"', html)
print(' ', ids[:80])

# 9) how does the donate button work? search for onclick/keywords in buttons
print('\n=== BUTTONS with پرداخت/کمک ===')
for m in re.finditer(r'<button[^>]*>(.{0,120}?)</button>', html, re.S):
    txt = re.sub(r'<[^>]+>', '', m.group(1)).strip()
    if any(k in txt for k in ['پرداخت', 'کمک', 'حمایت', 'اهداء', 'اهدا']):
        print(f'   pos={m.start():7d} | {txt[:80]}')
