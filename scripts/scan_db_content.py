#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
scan_db_content.py — اسکن محتوایی db/custom.db برای هماهنگی تغییرات اخیر سایت (v1.2.4..v1.2.9)
فقط خواندن (read-only) — هیچ تغییری نمی‌دهد.
گزارش: هر جدول/ستون/سطر که یکی از الگوها را دارد + پیش‌نمایش متن.
"""
import sqlite3, os, sys, hashlib, glob

DBS = ["/home/z/my-project/db/custom.db", "/home/z/my-project/.next/standalone/db/custom.db"]

CATS = {
    "عنوان منو (قدیم)": ['فروشگاه دست‌ساز', 'فروشگاه دست ساز'],
    "عنوان منو (جدید)": ['محصولات خیریه'],
    "فروشگاه محصولات دست": ['فروشگاه محصولات دست'],
    "سال تأسیس": ['سال ۱۴۰۱', 'سال 1401', 'سال ۱۴۰۴', 'سال 1404', 'تأسیس شد', 'تاسیس شد', 'تاریخ تأسیس', 'تاریخ تاسیس'],
    "شناسه/ثبت/مجوز": ['شناسه ملی', 'شماره ثبت', 'شماره مجوز', '۵۵۲۵۷', '55257', '۱۴۰۱۲۰۴۷۳۰۸', '14012047308', 'غیر تجاری', 'غير تجاري'],
    "کد پستی": ['۱۶۳۷۶۶۴۹۱۳', '1637664913'],
    "فاکتور/پروانه مالیاتی": ['دریافت فاکتور', 'فاکتور رسمی', 'پروانهٔ مالیاتی', 'پروانه مالیاتی'],
    "تیم/عنوان‌ها": ['مدیر خیریه', 'هیات مدیره', 'هیئت‌مدیره', 'هیئت مدیره'],
    "مدجو/یورو (نباید باشند)": ['مدجو', 'یورو'],
}

def clip(s, i, n, w=70):
    a = max(0, i - w); b = min(len(s), i + n + w)
    r = s[a:b].replace("\n", "⏎")
    return ("…" if a > 0 else "") + r + ("…" if b < len(s) else "")

for db in DBS:
    print("=" * 70)
    print("DB:", db)
    if not os.path.exists(db):
        print("  MISSING!"); continue
    h = hashlib.sha256(open(db, "rb").read()).hexdigest()[:16]
    print("  size=%d sha256[:16]=%s" % (os.path.getsize(db), h))
    con = sqlite3.connect("file:%s?mode=ro" % db, uri=True)
    con.text_factory = lambda b: b.decode("utf-8", "replace")
    cur = con.cursor()
    tables = [r[0] for r in cur.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
    print("  tables:", len(tables))
    total_hits = 0
    for t in tables:
        cols = [r[1] for r in cur.execute('PRAGMA table_info("%s")' % t)]
        if not cols:
            continue
        try:
            rows = cur.execute('SELECT rowid, * FROM "%s"' % t).fetchall()
        except Exception as e:
            print("  [skip %s: %s]" % (t, e)); continue
        for row in rows:
            rid = row[0]
            for ci, val in enumerate(row[1:]):
                if not isinstance(val, str) or len(val) < 3:
                    continue
                for cat, pats in CATS.items():
                    for p in pats:
                        i = val.find(p)
                        if i >= 0:
                            total_hits += 1
                            print('  HIT[%s] %s.%s rowid=%s: %s' % (cat, t, cols[ci], rid, clip(val, i, len(p))))
                            break  # یک کتگوری در هر ستون/سطر کافی است
    con.close()
    print("  TOTAL HITS:", total_hits)
print("=" * 70)
print("DONE")
