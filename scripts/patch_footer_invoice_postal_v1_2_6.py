# -*- coding: utf-8 -*-
"""
patch_footer_invoice_postal_v1_2_6.py — v1.2.6
  ۱) کارت سوم گرید «نمادها و مجوزها» (پروانهٔ مالیاتی با حاشیهٔ طلایی) →
     «دریافت فاکتور رسمی، مالیاتی» (aria-label + متن کارت)
  ۲) کد پستی: حذف جعبهٔ متنی زیر گرید → کارت چهارم گرید با آیکون map-pin
     هم‌اندازهٔ آیکون مجوز وزارت کشور (h-8 w-8)، دقیقاً زیر کارت وزارت کشور
  ۳) meta app-version: 1.2.0 → 1.2.6
دو لایه: index.html (SSR) + چانک 84e4c095c32ad3b2.js (hydration)
"""
import os, shutil, subprocess, sys

ROOT = '/home/z/my-project'
CHUNK = f'{ROOT}/public/site/_next/static/chunks/84e4c095c32ad3b2.js'
HTML = f'{ROOT}/public/site/index.html'
BK = '/tmp/footer-invoice-postal-backup-v126'
os.makedirs(BK, exist_ok=True)
for f in (CHUNK, HTML):
    shutil.copy2(f, BK)


def replace_once(text, old, new, tag):
    n = text.count(old)
    assert n == 1, f'[{tag}] expected 1, found {n}'
    print(f'  ok [{tag}]')
    return text.replace(old, new, 1)


# ================= چانک =================
js = open(CHUNK, encoding='utf-8').read()
print('== chunk ==')

# ۱) کارت پروانهٔ مالیاتی → دریافت فاکتور رسمی، مالیاتی
old_ar = '"aria-label":"پروانهٔ مالیاتی — مشاهده جزئیات"'
new_ar = '"aria-label":"دریافت فاکتور رسمی، مالیاتی"'
js = replace_once(js, old_ar, new_ar, 'aria-label')

old_tx = 'children:["پروانهٔ",(0,E.jsx)("br",{}),"مالیاتی"]'
new_tx = 'children:["دریافت فاکتور",(0,E.jsx)("br",{}),"رسمی، مالیاتی"]'
js = replace_once(js, old_tx, new_tx, 'card-text')

# ۲) کد پستی: جعبهٔ متنی → کارت چهارم گرید (زیر کارت وزارت کشور) با آیکون map-pin
old_box = (']}),(0,E.jsxs)("div",{className:"mt-3 rounded-xl border border-white/10 '
           'bg-white/5 p-3 text-center",children:[(0,E.jsx)("p",{className:'
           '"text-[10px] font-bold text-teal-100/80",children:"کد پستی موسسه"}),'
           '(0,E.jsx)("p",{dir:"ltr",className:"mt-1 text-sm font-extrabold '
           'tracking-wider text-white",children:"۱۶۳۷۶۶۴۹۱۳"})]})')
new_card = (',(0,E.jsxs)("div",{className:"flex aspect-square flex-col items-center '
            'justify-center gap-2 rounded-2xl border border-white/15 bg-white/5 p-3 '
            'text-center",children:[(0,E.jsx)(Ng,{className:"h-8 w-8 text-teal-200",'
            '"aria-hidden":!0}),(0,E.jsxs)("p",{className:"text-[10px] font-bold '
            'leading-4 text-teal-50",children:["کد پستی موسسه",(0,E.jsx)("br",{}),'
            '(0,E.jsx)("span",{dir:"ltr",className:"tracking-wider",'
            'children:"۱۶۳۷۶۶۴۹۱۳"})]})]})]})')
assert old_box in js, '[postal-box] old string not found'
# Ng (map-pin) باید پیش از جای درج تعریف شده باشد
i_ng = js.find('Ng=(0,T.default)("map-pin"')
i_box = js.find(old_box)
assert i_ng != -1 and i_box != -1 and i_ng < i_box, \
    f'[Ng-scope] ng={i_ng} box={i_box}'
js = js.replace(old_box, new_card, 1)
print('  ok [postal-card-in-grid] (Ng map-pin scope verified)')

open(CHUNK, 'w', encoding='utf-8').write(js)

# ================= index.html =================
html = open(HTML, encoding='utf-8').read()
print('== index.html ==')

html = replace_once(
    html,
    'aria-label="پروانهٔ مالیاتی — مشاهده جزئیات"',
    'aria-label="دریافت فاکتور رسمی، مالیاتی"',
    'aria-label')

html = replace_once(
    html,
    '<p class="text-[10px] font-bold leading-4 text-teal-50">پروانهٔ<br/>مالیاتی</p>',
    '<p class="text-[10px] font-bold leading-4 text-teal-50">دریافت فاکتور<br/>رسمی، مالیاتی</p>',
    'card-text')

old_box_html = ('</a></div><div class="mt-3 rounded-xl border border-white/10 '
                'bg-white/5 p-3 text-center"><p class="text-[10px] font-bold '
                'text-teal-100/80">کد پستی موسسه</p><p dir="ltr" class="mt-1 '
                'text-sm font-extrabold tracking-wider text-white">۱۶۳۷۶۶۴۹۱۳</p></div>')
new_card_html = ('</a><div class="flex aspect-square flex-col items-center justify-center '
                 'gap-2 rounded-2xl border border-white/15 bg-white/5 p-3 text-center">'
                 '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" '
                 'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" '
                 'stroke-linecap="round" stroke-linejoin="round" class="lucide '
                 'lucide-map-pin h-8 w-8 text-teal-200" aria-hidden="true">'
                 '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0'
                 'C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"></path>'
                 '<circle cx="12" cy="10" r="3"></circle></svg>'
                 '<p class="text-[10px] font-bold leading-4 text-teal-50">کد پستی موسسه'
                 '<br/><span dir="ltr" class="tracking-wider">۱۶۳۷۶۶۴۹۱۳</span></p></div></div>')
html = replace_once(html, old_box_html, new_card_html, 'postal-card-in-grid')

html = replace_once(
    html,
    '<meta name="app-version" content="1.2.0"/>',
    '<meta name="app-version" content="1.2.6"/>',
    'app-version')

open(HTML, 'w', encoding='utf-8').write(html)

# ================= راستی‌آزمایی =================
print('== verify ==')
js = open(CHUNK, encoding='utf-8').read()
html = open(HTML, encoding='utf-8').read()
checks = [
    ('chunk: aria-label قدیمی حذف شد', js.count('پروانهٔ مالیاتی — مشاهده جزئیات') == 0),
    ('chunk: aria-label جدید', js.count('"aria-label":"دریافت فاکتور رسمی، مالیاتی"') == 1),
    ('chunk: متن کارت جدید', js.count('children:["دریافت فاکتور",(0,E.jsx)("br",{}),"رسمی، مالیاتی"]') == 1),
    ('chunk: متن کارت قدیمی حذف شد', js.count('children:["پروانهٔ",(0,E.jsx)("br",{}),"مالیاتی"]') == 0),
    ('chunk: جعبهٔ کد پستی حذف شد', js.count('mt-3 rounded-xl border border-white/10 bg-white/5 p-3 text-center') == 0),
    ('chunk: کارت کد پستی با map-pin', js.count('(0,E.jsx)(Ng,{className:"h-8 w-8 text-teal-200"') == 1),
    ('chunk: شماره کد پستی حفظ شده', js.count('۱۶۳۷۶۶۴۹۱۳') == 1),
    ('html: aria-label قدیمی حذف شد', html.count('پروانهٔ مالیاتی — مشاهده جزئیات') == 0),
    ('html: aria-label جدید', html.count('aria-label="دریافت فاکتور رسمی، مالیاتی"') == 1),
    ('html: متن کارت جدید', html.count('دریافت فاکتور<br/>رسمی، مالیاتی') == 1),
    ('html: جعبهٔ کد پستی حذف شد', html.count('mt-3 rounded-xl border border-white/10 bg-white/5 p-3 text-center') == 0),
    ('html: کارت کد پستی با map-pin هم‌اندازه', html.count('lucide lucide-map-pin h-8 w-8 text-teal-200') == 1),
    ('html: شماره کد پستی حفظ شده', html.count('۱۶۳۷۶۶۴۹۱۳') == 1),
    ('html: meta app-version 1.2.6', html.count('<meta name="app-version" content="1.2.6"/>') == 1),
]
bad = [name for name, ok in checks if not ok]
for name, ok in checks:
    print(('  PASS ' if ok else '  FAIL ') + name)
if bad:
    print('FAILED:', bad); sys.exit(1)

r = subprocess.run(['node', '--check', CHUNK], capture_output=True, text=True)
print('node --check:', 'OK' if r.returncode == 0 else r.stderr[:300])
if r.returncode != 0: sys.exit(1)

print('ALL DONE — v1.2.6 footer invoice + postal card patch applied')
