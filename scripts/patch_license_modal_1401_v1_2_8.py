#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
patch_license_modal_1401_v1_2_8.py — v1.2.8
تصحیح تاریخ تأسیس در مودال مجوز وزارت کشور: ۱۴۰۴ → ۱۴۰۱
- license-modal.js  -> از قبل با Edit دستی پچ شده (v1.4.1)؛ این اسکریپت فقط verify می‌کند
- index.html        -> meta app-version 1.2.7 → 1.2.8 (assert count==1)
- VERSION           -> 1.2.8
- سینک .next/standalone/public/site/ (license-modal.js + index.html)
"""
import os, shutil, sys

ROOT   = "/home/z/my-project"
SITE   = os.path.join(ROOT, "public", "site")
STAND  = os.path.join(ROOT, ".next", "standalone", "public", "site")
BACKUP = "/tmp/license-modal-1401-backup-v128"

os.makedirs(BACKUP, exist_ok=True)

def read(p):
    with open(p, encoding="utf-8") as f:
        return f.read()

def write(p, s):
    with open(p, "w", encoding="utf-8", newline="") as f:
        f.write(s)

def backup(rel):
    src = os.path.join(SITE, rel)
    if os.path.exists(src):
        shutil.copy2(src, os.path.join(BACKUP, os.path.basename(rel) + "." + rel.replace("/", "_") + ".bak"))

fails = []

# ---------- 0) بکاپ ----------
for rel in ("index.html", "custom/license-modal.js", "VERSION"):
    backup(rel)

# ---------- 1) verify license-modal.js (پچ‌شده با Edit) ----------
LIC = os.path.join(SITE, "custom", "license-modal.js")
lic = read(LIC)
checks = [
    ("runtime row = سال ۱۴۰۱",        lic.count('<span>تاریخ تأسیس</span><b>سال ۱۴۰۱</b>') == 1),
    ("runtime row 1404 removed",      lic.count('<span>تاریخ تأسیس</span><b>سال ۱۴۰۴</b>') == 0),
    ("VERSION var = 1.4.1",           "var VERSION = '1.4.1';" in lic),
    ("header v1.4.1 note",            "v1.4.1: تصحیح به درخواست موسسه" in lic),
    ("history ۱۴۰۴ only in comments", all(l.strip().startswith("*") for l in lic.splitlines() if "۱۴۰۴" in l)),
    ("national ID row intact",        lic.count('<span>شناسه ملی</span><b>۱۴۰۱۲۰۴۷۳۰۸</b>') == 1),
    ("reg number row intact",         lic.count('<span>شماره ثبت</span><b>۵۵۲۵۷</b>') == 1),
    ("company type row intact",       lic.count('<span>نوع شرکت</span><b>موسسه غیر تجاری</b>') == 1),
]
for name, ok in checks:
    print(("PASS  " if ok else "FAIL  ") + name)
    if not ok:
        fails.append(name)

# ---------- 2) index.html: app-version 1.2.7 → 1.2.8 ----------
IDX = os.path.join(SITE, "index.html")
idx = read(IDX)
n_old = idx.count('<meta name="app-version" content="1.2.7"/>')
print("info  app-version 1.2.7 count =", n_old)
if n_old == 1:
    idx = idx.replace('<meta name="app-version" content="1.2.7"/>',
                      '<meta name="app-version" content="1.2.8"/>', 1)
    write(IDX, idx)
    print("PASS  index.html app-version → 1.2.8")
else:
    # شاید از قبل 1.2.8 شده باشد (اجرای مجدد) یا وضعیت نامعلوم
    n_new = idx.count('<meta name="app-version" content="1.2.8"/>')
    ok = (n_old == 0 and n_new == 1)
    print(("PASS  " if ok else "FAIL  ") + "index.html app-version already 1.2.8 (idempotent)")
    if not ok:
        fails.append("index.html app-version state unexpected: 1.2.7x%d 1.2.8x%d" % (n_old, n_new))
idx = read(IDX)
ok = idx.count('content="1.2.8"') == 1 and idx.count('content="1.2.7"') == 0
print(("PASS  " if ok else "FAIL  ") + "re-read index.html: exactly one 1.2.8, zero 1.2.7")
if not ok:
    fails.append("index.html re-read")

# ---------- 3) VERSION ----------
write(os.path.join(SITE, "VERSION"), "1.2.8\n")
v = read(os.path.join(SITE, "VERSION")).strip()
print(("PASS  " if v == "1.2.8" else "FAIL  ") + "VERSION file = " + v)
if v != "1.2.8":
    fails.append("VERSION file")

# ---------- 4) سینک standalone ----------
synced = []
for rel in ("custom/license-modal.js", "index.html", "VERSION"):
    src = os.path.join(SITE, rel)
    dst = os.path.join(STAND, rel)
    if os.path.exists(src) and os.path.exists(os.path.dirname(dst)):
        shutil.copy2(src, dst)
        synced.append(rel)
print("info  synced to standalone:", ", ".join(synced) if synced else "(none!)")

if os.path.exists(os.path.join(STAND, "custom", "license-modal.js")):
    a = read(os.path.join(STAND, "custom", "license-modal.js"))
    b = read(LIC)
    print(("PASS  " if a == b else "FAIL  ") + "standalone license-modal.js identical")
    if a != b:
        fails.append("standalone license-modal.js sync")
    ai = read(os.path.join(STAND, "index.html"))
    bi = read(IDX)
    print(("PASS  " if ai == bi else "FAIL  ") + "standalone index.html identical")
    if ai != bi:
        fails.append("standalone index.html sync")
else:
    print("FAIL  standalone mirror path missing")
    fails.append("standalone mirror path")

# ---------- نتیجه ----------
print("=" * 50)
if fails:
    print("RESULT: %d FAIL ->" % len(fails), "; ".join(fails))
    sys.exit(1)
print("RESULT: ALL PASS (v1.2.8)")
