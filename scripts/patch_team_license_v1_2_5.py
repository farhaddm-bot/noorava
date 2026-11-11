# -*- coding: utf-8 -*-
"""
patch_team_license_v1_2_5.py — v1.2.5
  ۱) تیم مدیریت: پیشوند «آقای» برای هر ۷ نام
  ۲) حذف «مدیر موسسه خیریه نور احسان فاطمی» از زیر همه اسامی
  ۳) زیر «حیدر یدایی» → «مدیر خیریه»
  ۴) اصلاح محاسبهٔ حروف اول آواتار (حذف پیشوند «آقای»)
  ۵) license-modal v1.3.0: حذف دائمی تصویر مجوز؛ کلیک کارت → «شماره مجوز ۵۵۲۵۷»
دو لایه: index.html (SSR) + چانک 84e4c095c32ad3b2.js (hydration)
"""
import os, shutil, subprocess, sys

ROOT = '/home/z/my-project'
CHUNK = f'{ROOT}/public/site/_next/static/chunks/84e4c095c32ad3b2.js'
HTML = f'{ROOT}/public/site/index.html'
LIC_IMG = f'{ROOT}/public/site/images/license-ministry.jpg'
BK = '/tmp/team-license-backup-v125'
os.makedirs(BK, exist_ok=True)
for f in (CHUNK, HTML, f'{ROOT}/public/site/custom/license-modal.js'):
    shutil.copy2(f, BK)
Z = '\u200c'  # نیم‌فاصله


def replace_once(text, old, new, tag):
    n = text.count(old)
    assert n == 1, f'[{tag}] expected 1, found {n}'
    print(f'  ok [{tag}]')
    return text.replace(old, new, 1)


# ================= چانک =================
js = open(CHUNK, encoding='utf-8').read()
print('== chunk ==')

MEMBERS = ['حیدر یدایی', 'محمدرضا شکیبا', 'فرج الله حسینی', 'حسین صدری نیا',
           'محمد صدری نیا', 'حسین یدایی', 'فرهاد دانش مقدم']
D = f'مدیر موسسه خیریه نور احسان فاطمی'
R = f'عضو هیئت{Z}مدیره'

old_t6 = 't6=[' + ','.join(
    '{{name:"{n}",role:"{r}",detail:"{d}"}}'.format(n=n, r=R, d=D) for n in MEMBERS) + ']'
new_t6 = ('t6=[{name:"آقای حیدر یدایی",role:"' + R + '",detail:"مدیر خیریه"},'
          + ','.join('{{name:"آقای {n}",role:"{r}"}}'.format(n=n, r=R)
                     for n in MEMBERS[1:]) + ']')
js = replace_once(js, old_t6, new_t6, 't6-array')

old_ini = '.replace("دکتر ","").replace("مهندس ","").split(" ").slice(0,2)'
new_ini = '.replace("دکتر ","").replace("مهندس ","").replace("آقای ","").split(" ").slice(0,2)'
js = replace_once(js, old_ini, new_ini, 'avatar-initials-strip')

open(CHUNK, 'w', encoding='utf-8').write(js)

# ================= index.html =================
html = open(HTML, encoding='utf-8').read()
print('== index.html ==')

# ۱) پیشوند «آقای» برای ۷ نام
for n in MEMBERS:
    old = f'<p class="truncate text-[13px] font-bold">{n}</p>'
    new = f'<p class="truncate text-[13px] font-bold">آقای {n}</p>'
    html = replace_once(html, old, new, f'name:{n}')

# ۲) بلوک حیدر یدایی → detail = مدیر خیریه
old_h = ('<p class="truncate text-[13px] font-bold">آقای حیدر یدایی</p>'
         f'<p class="text-[11px] font-medium text-teal-800">{R}</p>'
         f'<p class="truncate text-[11px] text-muted-foreground">{D}</p>')
new_h = ('<p class="truncate text-[13px] font-bold">آقای حیدر یدایی</p>'
         f'<p class="text-[11px] font-medium text-teal-800">{R}</p>'
         '<p class="truncate text-[11px] text-muted-foreground">مدیر خیریه</p>')
html = replace_once(html, old_h, new_h, 'heydar-detail')

# ۳) حذف detail از ۶ نفر باقی‌مانده
old_d = f'<p class="truncate text-[11px] text-muted-foreground">{D}</p>'
n = html.count(old_d)
assert n == 6, f'expected 6 remaining details, found {n}'
html = html.replace(old_d, '<p class="truncate text-[11px] text-muted-foreground"></p>')
print(f'  ok [remove-detail x{n}]')

open(HTML, 'w', encoding='utf-8').write(html)

# ================= راستی‌آزمایی =================
print('== verify ==')
js = open(CHUNK, encoding='utf-8').read()
html = open(HTML, encoding='utf-8').read()
checks = [
    ('chunk: detail قدیمی حذف شد', js.count(D) == 0),
    ('chunk: مدیر خیریه برای حیدر', js.count('detail:"مدیر خیریه"') == 1),
    ('chunk: ۷ پیشوند آقای', js.count('name:"آقای ') == 7),
    ('chunk: strip آقای در initials', js.count('.replace("آقای ","")') == 1),
    ('html: detail قدیمی حذف شد', html.count(D) == 0),
    ('html: مدیر خیریه', html.count('>مدیر خیریه</p>') == 1),
    ('html: ۷ پیشوند آقای', html.count('>آقای ') == 7),
]
bad = [name for name, ok in checks if not ok]
for name, ok in checks:
    print(('  PASS ' if ok else '  FAIL ') + name)
if bad:
    print('FAILED:', bad); sys.exit(1)

r = subprocess.run(['node', '--check', CHUNK], capture_output=True, text=True)
print('node --check:', 'OK' if r.returncode == 0 else r.stderr[:300])
if r.returncode != 0: sys.exit(1)

# حذف دائمی تصویر مجوز
if os.path.exists(LIC_IMG):
    os.remove(LIC_IMG)
    print('deleted:', os.path.relpath(LIC_IMG, ROOT))
st = f'{ROOT}/.next/standalone/public/site/images/license-ministry.jpg'
if os.path.exists(st):
    os.remove(st)
    print('deleted standalone copy')

print('ALL DONE — v1.2.5 team + license patch applied')
