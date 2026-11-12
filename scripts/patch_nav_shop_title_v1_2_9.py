#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
patch_nav_shop_title_v1_2_9.py — v1.2.9
۱) عنوان «فروشگاه دست‌ساز» → «محصولات خیریه» در هر دو لایهٔ فریز (SSR + hydration) — ۳ مورد در هر لایه
۲) src آینده: public-header.tsx (لینک منو) + shop/page.tsx (eyebrow) — بدون دست‌زدن به برند «فروشگاه دست‌ساز همراهان نور»
۳) هماهنگی DB: org.foundation_info — registrationNo/nationalNo پر می‌شوند + کلیدهای postalCode/foundingYearJalali/companyTypeFa
۴) بامپ نسخه: VERSION + meta app-version 1.2.9 + سینک .next/standalone (فایل‌ها + db)
"""
import os, sys, json, time, shutil, sqlite3

ROOT  = "/home/z/my-project"
SITE  = os.path.join(ROOT, "public", "site")
CHUNK = os.path.join(SITE, "_next", "static", "chunks", "84e4c095c32ad3b2.js")
STAND = os.path.join(ROOT, ".next", "standalone")
BACKUP = "/tmp/nav-title-v129-backup"
os.makedirs(BACKUP, exist_ok=True)

OLD = 'فروشگاه دست\u200cساز'          # با نیم‌فاصلهٔ U+200C
NEW = 'محصولات خیریه'
fails = []

def read(p):
    with open(p, encoding="utf-8") as f: return f.read()
def write(p, s):
    with open(p, "w", encoding="utf-8", newline="") as f: f.write(s)
def backup(p, tag):
    if os.path.exists(p):
        dst = os.path.join(BACKUP, tag.replace("/", "_") + "_" + os.path.basename(p) + ".bak")
        n = 1
        while os.path.exists(dst): dst += ".%d" % n; n += 1
        shutil.copy2(p, dst)

def patch_file(path, tag, pairs):
    """pairs = [(old, new, expected_count), ...]"""
    backup(path, tag)
    s = read(path)
    for old, new, want in pairs:
        c_old, c_new = s.count(old), s.count(new)
        if c_old == want and c_new == 0:
            s = s.replace(old, new)          # پچ عادی
        elif c_old == 0 and c_new == want:
            pass                              # از قبل پچ شده (idempotent)
        else:
            print("FAIL  %s: count old=%d new=%d want=%d" % (tag, c_old, c_new, want)); fails.append(tag); return False
    write(path, s)
    # verify بعد از نوشتن
    s2 = read(path)
    ok = all(s2.count(old) == 0 and s2.count(new) == want for old, new, want in pairs)  # old شامل زیرمجموعهٔ new نیست
    print(("PASS  " if ok else "FAIL  ") + tag + " patched & verified")
    if not ok: fails.append(tag)
    return ok

# ---------- 1) index.html: ۳ عنوان + متا ----------
IDX = os.path.join(SITE, "index.html")
patch_file(IDX, "index.html", [
    ('>' + OLD + '</a>',                  '>' + NEW + '</a>', 2),    # منوی دسکتاپ + لینک فوتر
    ('>' + OLD + '</span>',               '>' + NEW + '</span>', 1),  # برچسب (eyebrow) بخش فروشگاه
    ('<meta name="app-version" content="1.2.8"/>', '<meta name="app-version" content="1.2.9"/>', 1),
])

# ---------- 2) چانک hydration: ۳ مورد ----------
patch_file(CHUNK, "chunk", [
    ('label:"' + OLD + '"',   'label:"' + NEW + '"', 2),      # t7 (دسکتاپ) + Nw (موبایل/فوتر)
    ('eyebrow:"' + OLD + '"', 'eyebrow:"' + NEW + '"', 1),    # برچسب بخش فروشگاه
])

# ---------- 3) src برای بیلدهای آینده ----------
PUB = os.path.join(ROOT, "src", "components", "nec", "shop", "public-header.tsx")
patch_file(PUB, "public-header.tsx", [
    ('<Link href="/shop" className="font-bold text-primary">' + OLD + '</Link>',
     '<Link href="/shop" className="font-bold text-primary">' + NEW + '</Link>', 1),
])
SHOP = os.path.join(ROOT, "src", "app", "shop", "page.tsx")
patch_file(SHOP, "shop/page.tsx", [
    ('>' + OLD + '</span>', '>' + NEW + '</span>', 1),
])
# اطمینان: برند «فروشگاه دست‌ساز همراهان نور» دست‌نخورده
for p in (PUB, SHOP):
    s = read(p)
    if 'فروشگاه دست\u200cساز همراهان نور' not in s:
        print("FAIL  brand line lost in", p); fails.append(p)

# ---------- 4) DB: org.foundation_info در هر دو نسخه ----------
NEW_KEYS = {"registrationNo": "55257", "nationalNo": "14012047308",
            "postalCode": "1637664913", "foundingYearJalali": "1401", "companyTypeFa": "موسسه غیر تجاری"}
for db in ("db/custom.db", ".next/standalone/db/custom.db"):
    path = os.path.join(ROOT, db)
    if not os.path.exists(path):
        print("FAIL  DB missing:", db); fails.append(db); continue
    backup(path, "db_" + db.replace("/", "_"))
    con = sqlite3.connect(path)
    cur = con.cursor()
    row = cur.execute("SELECT rowid, valueJson, version FROM SystemSetting WHERE key='org.foundation_info'").fetchone()
    if not row:
        print("FAIL  org.foundation_info not found in", db); fails.append(db); continue
    rid, vj, ver = row
    obj = json.loads(vj)
    if all(obj.get(k) == val for k, val in NEW_KEYS.items()):
        print("PASS  %s foundation_info already in sync (skip)" % db)
        con.close(); continue
    obj.update(NEW_KEYS)
    nv = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    now = str(int(time.time() * 1000))
    cur.execute("UPDATE SystemSetting SET valueJson=?, version=?, updatedAt=? WHERE rowid=?",
                (nv, str(int(ver) + 1), now, rid))
    con.commit()
    # verify
    v2 = json.loads(cur.execute("SELECT valueJson FROM SystemSetting WHERE rowid=?", (rid,)).fetchone()[0])
    ok = all(v2.get(k) == val for k, val in NEW_KEYS.items()) and v2.get("legalNameFa") == "موسسه خیریه نور احسان فاطمی"
    n_upd = cur.execute("SELECT changes()").fetchone()[0] if False else "done"
    con.close()
    print(("PASS  " if ok else "FAIL  ") + db + " foundation_info updated (version %s→%s)" % (ver, int(ver) + 1))
    if not ok: fails.append(db)

# ---------- 5) VERSION + سینک standalone ----------
write(os.path.join(SITE, "VERSION"), "1.2.9\n")
v = read(os.path.join(SITE, "VERSION")).strip()
print(("PASS  " if v == "1.2.9" else "FAIL  ") + "VERSION file = " + v)
if v != "1.2.9": fails.append("VERSION")

sync_map = [
    (IDX, os.path.join(STAND, "public/site/index.html")),
    (os.path.join(SITE, "VERSION"), os.path.join(STAND, "public/site/VERSION")),
    (CHUNK, os.path.join(STAND, "public/site/_next/static/chunks/84e4c095c32ad3b2.js")),
    (os.path.join(ROOT, "db/custom.db"), os.path.join(STAND, "db/custom.db")),
]
for src, dst in sync_map:
    if os.path.exists(dst) or os.path.exists(os.path.dirname(dst)):
        shutil.copy2(src, dst)
        same = read(src) == read(dst) if src.endswith((".html", ".js", ".9")) or "VERSION" in src else os.path.getsize(src) == os.path.getsize(dst)
        print(("PASS  " if same else "FAIL  ") + "sync " + os.path.relpath(dst, ROOT))
        if not same: fails.append("sync " + dst)
    else:
        print("FAIL  sync target missing:", dst); fails.append(dst)

# ---------- نتیجه ----------
print("=" * 60)
if fails:
    print("RESULT: %d FAIL ->" % len(fails), "; ".join(map(str, fails)))
    sys.exit(1)
print("RESULT: ALL PASS (v1.2.9)")
