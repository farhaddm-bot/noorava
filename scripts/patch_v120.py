#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
patch_v120.py — ارتقای بستهٔ استاتیک خیریه از v1.1.0 به v1.2.0
--------------------------------------------------------------
۱) پچ چانک اصلی React: نمایش store درگاه پرداخت به‌صورت سراسری
   window.__NEC_PAY (برای باز کردن درگاه با مبلغ دلخواه از فرم‌های جدید)
۲) index.html: بروزرسانی متا نسخه + تزریق help-methods.css/js
"""
import io, sys, re

ROOT = '/home/z/my-project/download/noor-ehsan-fatemi-site-v1.2.0'
CHUNK = ROOT + '/_next/static/chunks/84e4c095c32ad3b2.js'
INDEX = ROOT + '/index.html'

# ---------- ۱) پچ چانک ----------
js = io.open(CHUNK, encoding='utf-8').read()
ANCHOR = 'closePayment:()=>e({open:!1})}));'
PATCH = ANCHOR + 'window.__NEC_PAY=NB;'
if '__NEC_PAY' in js:
    print('chunk: already patched')
elif ANCHOR in js:
    n = js.count(ANCHOR)
    assert n == 1, f'anchor count={n}'
    js = js.replace(ANCHOR, PATCH, 1)
    io.open(CHUNK, 'w', encoding='utf-8').write(js)
    print('chunk: patched -> window.__NEC_PAY=NB')
else:
    # جستجوی انعطاف‌پذیر
    m = re.search(r'closePayment:\(\)=>e\(\{open:!1\}\)\}\)\);', js)
    if not m:
        sys.exit('chunk: ANCHOR NOT FOUND — بررسی دستی لازم است')
    js = js[:m.end()] + 'window.__NEC_PAY=NB;' + js[m.end():]
    io.open(CHUNK, 'w', encoding='utf-8').write(js)
    print('chunk: patched (flexible)')

# ---------- ۲) index.html ----------
html = io.open(INDEX, encoding='utf-8').read()

# نسخه
html = html.replace('<meta name="app-version" content="1.1.0"/>',
                    '<meta name="app-version" content="1.2.0"/>')
html = html.replace('<meta name="app-build" content="2026-11-08"/>',
                    '<meta name="app-build" content="2026-11-08-r2"/>')
if 'app-version" content="1.2.0' not in html:
    sys.exit('index: version meta not found!')
print('index: version meta -> 1.2.0')

# تزریق CSS در head (بعد از mobile-opt.css اگر بود، وگرنه قبل از </head>)
css_tag = '<link rel="stylesheet" href="/custom/help-methods.css"/>'
if 'help-methods.css' not in html:
    if 'mobile-opt.css' in html:
        m = re.search(r'<link[^>]*mobile-opt\.css[^>]*/>', html)
        html = html[:m.end()] + css_tag + html[m.end():]
    else:
        html = html.replace('</head>', css_tag + '</head>')
    print('index: css injected')

# تزریق JS قبل از </body> (بعد از mobile-opt.js)
js_tag = '<script defer src="/custom/help-methods.js"></script>'
if 'help-methods.js' not in html:
    if 'mobile-opt.js' in html:
        m = re.search(r'<script[^>]*mobile-opt\.js[^>]*></script>', html)
        html = html[:m.end()] + js_tag + html[m.end():]
    else:
        html = html.replace('</body>', js_tag + '</body>')
    print('index: js injected')

# کامنت نسخه
html = re.sub(r'<!--\s*build:.*?-->', '<!-- build: 1.2.0 / 2026-11-08 / help-methods -->', html, count=1)

io.open(INDEX, 'w', encoding='utf-8').write(html)
print('index: saved,', len(html), 'bytes')
