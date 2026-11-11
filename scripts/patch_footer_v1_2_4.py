# -*- coding: utf-8 -*-
"""
patch_footer_v1_2_4.py — v1.2.4 footer changes for frozen site (noor-ef)
  1) ستون برند فوتر: تیتر «درباره ما» + توضیحات با سال تأسیس ۱۴۰۱
  2) حذف ردیف‌های «مجوز رسمی وزارت کشور» و «نماد اعتماد الکترونیکی» از ستون برند
  3) انتقال «پروانهٔ مالیاتی» به ستون «نمادها و مجوزها» (کارت سوم گرید)
سینک دو لایه: index.html (SSR) + چانک 84e4c095c32ad3b2.js (منبع hydration)
سپس سینک به .next/standalone/public/site/
"""
import shutil, subprocess, sys, os

ROOT = '/home/z/my-project'
CHUNK = f'{ROOT}/public/site/_next/static/chunks/84e4c095c32ad3b2.js'
HTML = f'{ROOT}/public/site/index.html'
BK = '/tmp/footer-backup-v124'
os.makedirs(BK, exist_ok=True)
shutil.copy2(CHUNK, f'{BK}/84e4c095c32ad3b2.js')
shutil.copy2(HTML, f'{BK}/index.html')


def replace_once(text, old, new, tag):
    n = text.count(old)
    assert n == 1, f'[{tag}] expected 1 occurrence, found {n}'
    print(f'  ok [{tag}]')
    return text.replace(old, new, 1)


# ---------------- چانک (منبع hydration) ----------------
js = open(CHUNK, encoding='utf-8').read()
print('== chunk ==')

# ۱) تیتر «درباره ما» + سال تأسیس ۱۴۰۱
old1 = ('(0,E.jsx)(t8,{light:!0}),(0,E.jsxs)("p",{className:"text-xs leading-7 text-teal-100/75",'
        'children:["موسسه خیریه نور احسان فاطمی","؛ موسسه\u200cای مستقل و غیردولتی که از سال ۱۳۹۷ '
        'با محوریت توانمندسازی خانوارهای تحت پوشش، به\u200cجای کمکِ لحظه\u200cای، مسیر درآمد پایدار '
        'می\u200cسازد."]}')
new1 = ('(0,E.jsx)(t8,{light:!0}),(0,E.jsx)("h3",{className:"text-sm font-extrabold text-white",'
        'children:"درباره ما"}),(0,E.jsxs)("p",{className:"text-xs leading-7 text-teal-100/75",'
        'children:["موسسه خیریه نور احسان فاطمی","؛ موسسه\u200cای مستقل و غیردولتی که در سال ۱۴۰۱ '
        'تأسیس شد و با محوریت توانمندسازی خانوارهای تحت پوشش، به\u200cجای کمکِ لحظه\u200cای، '
        'مسیر درآمد پایدار می\u200cسازد."]}')
js = replace_once(js, old1, new1, 'about-heading+1401')

# ۲) حذف کامل لیست نشان‌های ستون برند (Nj.map)
start_a = ',(0,E.jsx)("div",{className:"flex flex-col gap-2",children:Nj.map('
end_a = '},e.title))})'
assert js.count(start_a) == 1, 'badge-list start anchor not unique'
i = js.find(start_a)
j = js.find(end_a, i)
assert j != -1, 'badge-list end anchor not found'
removed = js[i:j + len(end_a)]
assert 'e.icon' in removed and 'e.title' in removed and 'e.sub' in removed, 'unexpected slice'
assert 'پروانهٔ' not in removed, 'unexpected literal in slice'
print(f'  ok [remove-badge-list] slice={len(removed)} chars')
js = js[:i] + js[j + len(end_a):]

# ۳) کارت «پروانهٔ مالیاتی» در گرید ستون «نمادها و مجوزها»
old3 = '"وزارت کشور"]})]})]}),(0,E.jsxs)("div",{className:"mt-3 rounded-xl'
card3 = (',(0,E.jsxs)("a",{href:"#transparency",className:"flex aspect-square flex-col items-center '
         'justify-center gap-2 rounded-2xl border border-white/15 bg-white/5 p-3 text-center '
         'transition-colors hover:border-amber-300/50","aria-label":"پروانهٔ مالیاتی — مشاهده جزئیات",'
         'children:[(0,E.jsx)(_,{className:"h-8 w-8 text-teal-200","aria-hidden":!0}),'
         '(0,E.jsxs)("p",{className:"text-[10px] font-bold leading-4 text-teal-50",'
         'children:["پروانهٔ",(0,E.jsx)("br",{}),"مالیاتی"]})]})')
new3 = '"وزارت کشور"]})]})' + card3 + ']}),(0,E.jsxs)("div",{className:"mt-3 rounded-xl'
js = replace_once(js, old3, new3, 'tax-card-in-badges-grid')

open(CHUNK, 'w', encoding='utf-8').write(js)

# ---------------- index.html (SSR / بدون JS) ----------------
html = open(HTML, encoding='utf-8').read()
print('== index.html ==')

oldA = 'موسسه خیریه</span></span></a><p class="text-xs leading-7 text-teal-100/75">'
newA = ('موسسه خیریه</span></span></a><h3 class="text-sm font-extrabold text-white">درباره ما</h3>'
        '<p class="text-xs leading-7 text-teal-100/75">')
html = replace_once(html, oldA, newA, 'about-heading')

oldB = 'از سال ۱۳۹۷ با محوریت'
newB = 'در سال ۱۴۰۱ تأسیس شد و با محوریت'
html = replace_once(html, oldB, newB, 'founding-year-1401')

# حذف لیست نشان‌ها (فقط داخل بازهٔ footer)
f0 = html.find('<footer')
f1 = html.find('</footer>')
assert f0 != -1 and f1 > f0
foot = html[f0:f1]
startC = '<div class="flex flex-col gap-2">'
endC = 'صادرکنندهٔ قبض رسمی</p></div></div>'
assert foot.count(startC) == 1, 'footer badge-list start not unique'
ci = foot.find(startC)
cj = foot.find(endC, ci)
assert cj != -1, 'footer badge-list end not found'
removed_foot = foot[ci:cj + len(endC)]
assert 'مجوز رسمی وزارت کشور' in removed_foot and 'نماد اعتماد الکترونیکی' in removed_foot
print(f'  ok [remove-badge-list] slice={len(removed_foot)} chars')
html = html[:f0] + foot[:ci] + foot[cj + len(endC):] + html[f1:]

oldD = 'وزارت کشور</p></a></div><div class="mt-3 rounded-xl'
cardD = ('<a href="#transparency" class="flex aspect-square flex-col items-center justify-center gap-2 '
         'rounded-2xl border border-white/15 bg-white/5 p-3 text-center transition-colors '
         'hover:border-amber-300/50" aria-label="پروانهٔ مالیاتی — مشاهده جزئیات">'
         '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" '
         'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" '
         'class="lucide lucide-shield-check h-8 w-8 text-teal-200" aria-hidden="true">'
         '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 '
         '4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"></path>'
         '<path d="m9 12 2 2 4-4"></path></svg>'
         '<p class="text-[10px] font-bold leading-4 text-teal-50">پروانهٔ<br/>مالیاتی</p></a>')
newD = 'وزارت کشور</p></a>' + cardD + '</div><div class="mt-3 rounded-xl'
html = replace_once(html, oldD, newD, 'tax-card-in-badges-grid')

open(HTML, 'w', encoding='utf-8').write(html)

# ---------------- راستی‌آزمایی ----------------
print('== verify ==')
js = open(CHUNK, encoding='utf-8').read()
html = open(HTML, encoding='utf-8').read()
checks = [
    ('chunk درباره ما', js.count('درباره ما') == 1),
    ('chunk ۱۳۹۷ حذف شد', js.count('۱۳۹۷') == 0),
    ('chunk در سال ۱۴۰۱', js.count('در سال ۱۴۰۱ تأسیس شد') == 1),
    ('chunk Nj.map حذف شد', js.count('Nj.map') == 0),
    ('chunk کارت پروانه مالیاتی', js.count('پروانهٔ مالیاتی — مشاهده جزئیات') == 1),
    ('html درباره ما', html.count('درباره ما') == 1),
    ('html ۱۳۹۷ حذف شد', html.count('۱۳۹۷') == 0),
    ('html در سال ۱۴۰۱', html.count('در سال ۱۴۰۱ تأسیس شد') == 1),
    ('html شماره ثبت حذف شد', html.count('شماره ثبت ۵۵۲۵۷') == 0),
    ('html کارت پروانه مالیاتی', html.count('پروانهٔ مالیاتی — مشاهده جزئیات') == 1),
    ('html اینماد — قابل استعلام حذف شد', html.count('اینماد — قابل استعلام') == 0),
]
bad = [name for name, ok in checks if not ok]
for name, ok in checks:
    print(('  PASS ' if ok else '  FAIL ') + name)
if bad:
    print('FAILED:', bad)
    sys.exit(1)

# سینتکس چانک
r = subprocess.run(['node', '--check', CHUNK], capture_output=True, text=True)
print('node --check:', 'OK' if r.returncode == 0 else r.stderr[:400])
if r.returncode != 0:
    sys.exit(1)

# سینک به standalone
SYNC = [
    (CHUNK, f'{ROOT}/.next/standalone/public/site/_next/static/chunks/84e4c095c32ad3b2.js'),
    (HTML, f'{ROOT}/.next/standalone/public/site/index.html'),
]
for src, dst in SYNC:
    if os.path.exists(dst):
        shutil.copy2(src, dst)
        print('synced ->', os.path.relpath(dst, ROOT))
    else:
        print('WARN standalone missing:', dst)

print('ALL DONE — v1.2.4 footer patch applied')
