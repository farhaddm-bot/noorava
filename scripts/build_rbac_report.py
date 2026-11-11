# -*- coding: utf-8 -*-
"""
RBAC permission matrix report (Persian, RTL) — from live SQLite DB.
Sheets:
  1) خلاصه نقش‌ها    — role summary (count, portal, top families, assigned accounts)
  2) ماتریس دسترسی   — 170 permissions × 23 roles matrix with ✓
  3) کاربران و نقش‌ها — staff/public accounts mapped to roles
"""
import sys, os, sqlite3

XLSX_SKILL_DIR = "/home/z/my-project/skills/xlsx"
for sub in [XLSX_SKILL_DIR, os.path.join(XLSX_SKILL_DIR, "templates")]:
    if sub not in sys.path:
        sys.path.insert(0, sub)

from base import (FONT_NAME, HEADER_BOLD, PRIMARY, NEUTRAL_900, NEUTRAL_600,
                  setup_sheet, style_header_row, style_data_row, style_total_row,
                  font_body, font_caption)
from openpyxl import Workbook
from openpyxl.styles import Font, Alignment
from openpyxl.utils import get_column_letter

DB = "/home/z/my-project/db/custom.db"
OUT = "/home/z/my-project/download/ماتریس-دسترسی-نقش‌ها.xlsx"

FAMILY_FA = {
    "finance": "مالی", "donation": "کمک مالی", "content": "محتوا", "org": "سازمانی",
    "case": "پرونده حمایتی", "public": "سامانه عمومی", "beneficiary": "مددجو",
    "catalog": "کاتالوگ فروشگاه", "order": "سفارش", "iam": "هویت و دسترسی",
    "communication": "ارتباطات", "inventory": "انبار", "campaign": "کمپین",
    "person": "اشخاص", "program": "توانمندسازی", "report": "گزارش",
    "sponsorship": "حمایت از مددجو", "workflow": "گردش کار", "compliance": "انطباق",
    "config": "پیکربندی", "monitoring": "پایش", "calendar": "تقویم", "production": "تولید",
}
PORTAL_FA = {"office": "سازمانی", "public": "عمومی"}

con = sqlite3.connect(DB)

roles = con.execute("""
    select r.id, r.code, r.nameFa, r.portal, count(rp.permissionId) n
    from Role r left join RolePermission rp on rp.roleId = r.id
    group by r.id order by r.portal, n desc, r.code
""").fetchall()

perms = con.execute("""
    select p.code, p.family, p.descriptionEn from Permission p
    where p.deletedAt is null order by p.family, p.code
""").fetchall()

matrix = {}  # (role_id, perm_code) -> True
for rid, pcode in con.execute("select rp.roleId, p.code from RolePermission rp join Permission p on p.id=rp.permissionId"):
    matrix[(rid, pcode)] = True

user_roles = {}
for email, rcode, rfa, status in con.execute("""
    select u.email, r.code, r.nameFa, coalesce(sm.status, '—')
    from User u
    left join UserRole ur on ur.userId = u.id
    left join Role r on r.id = ur.roleId
    left join StaffMembership sm on sm.userId = u.id
    where u.deletedAt is null and r.id is not null order by u.email
"""):
    if email:
        user_roles.setdefault((rcode, rfa), []).append((email, status))

role_perms = {}
for rid, code, *_ in roles:
    role_perms[rid] = sorted(pc for (r, pc) in matrix if r == rid)

wb = Workbook()

# ---------------------------------------------------------------- Sheet 1
ws1 = wb.active
ws1.title = "خلاصه نقش‌ها"
ws1.sheet_view.rightToLeft = True
h1 = ["کد نقش", "نام نقش", "حوزه", "تعداد دسترسی", "خانواده‌های اصلی دسترسی", "حساب‌های متصل"]
last1 = len(h1) + 1
setup_sheet(ws1, title="خلاصهٔ نقش‌ها و سطح دسترسی — موسسه خیریه نور احسان فاطمی", last_col=last1)
for i, h in enumerate(h1, 2):
    ws1.cell(row=4, column=i, value=h)
style_header_row(ws1, row_num=4, col_start=2, col_end=last1)

for i, (rid, code, nameFa, portal, n) in enumerate(roles):
    fam = {}
    for pc in role_perms[rid]:
        f = next(p[1] for p in perms if p[0] == pc)
        fam[f] = fam.get(f, 0) + 1
    top = sorted(fam.items(), key=lambda x: -x[1])[:4]
    parts = [f"{FAMILY_FA.get(f, f)} {c}" for f, c in top]
    if len(fam) > 4:
        parts.append(f"+ {len(fam) - 4} خانوادهٔ دیگر")
    accounts = user_roles.get((code, nameFa), [])
    acc = "، ".join(a[0].split("@")[0] for a in accounts) if accounts else "—"
    row = [code, nameFa, PORTAL_FA.get(portal, portal), n, " · ".join(parts), acc]
    r = 5 + i
    for c, v in enumerate(row, 2):
        ws1.cell(row=r, column=c, value=v)
    ws1.cell(row=r, column=5).alignment = Alignment(horizontal="center", vertical="center")
    style_data_row(ws1, row_num=r, col_start=2, col_end=last1, row_index=i)

tr = 5 + len(roles)
ws1.cell(row=tr, column=2, value="جمع کل")
ws1.cell(row=tr, column=5, value=sum(x[4] for x in roles))
style_total_row(ws1, row_num=tr, col_start=2, col_end=last1)
note = tr + 2
ws1.cell(row=note, column=2,
         value=f"منبع: دیتابیس زندهٔ سامانه — {len(roles)} نقش، {len(perms)} دسترسی، "
               f"{sum(x[4] for x in roles)} پیوند نقش-دسترسی. تنها «حامی سازمانی» و «نمایندهٔ حامی سازمانی» مجموعهٔ دسترسی یکسان دارند.")
ws1.cell(row=note, column=2).font = font_caption()
for col, w in {"B": 26, "C": 22, "D": 10, "E": 14, "F": 46, "G": 30}.items():
    ws1.column_dimensions[col].width = w

# ---------------------------------------------------------------- Sheet 2
ws2 = wb.create_sheet("ماتریس دسترسی")
ws2.sheet_view.rightToLeft = True
n_roles = len(roles)
last2 = 4 + n_roles  # B=code C=family D=desc, E.. = roles
setup_sheet(ws2, title="ماتریس کامل دسترسی‌ها (۱۷۰ دسترسی × ۲۳ نقش)", last_col=last2)
hdr = ["کد دسترسی", "خانواده", "توضیح"] + [r[2] for r in roles]
for i, h in enumerate(hdr, 2):
    ws2.cell(row=4, column=i, value=h)
style_header_row(ws2, row_num=4, col_start=2, col_end=last2)
ws2.row_dimensions[4].height = 46

check_font = Font(name=FONT_NAME, size=11, color=PRIMARY)
dash_font = Font(name=FONT_NAME, size=9, color=NEUTRAL_600)
for i, (pcode, fam, desc) in enumerate(perms):
    r = 5 + i
    ws2.cell(row=r, column=2, value=pcode)
    ws2.cell(row=r, column=3, value=FAMILY_FA.get(fam, fam))
    ws2.cell(row=r, column=4, value=desc)
    for j, (rid, code, nameFa, portal, n) in enumerate(roles):
        cell = ws2.cell(row=r, column=5 + j, value="✓" if (rid, pcode) in matrix else "")
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.font = check_font if (rid, pcode) in matrix else dash_font
    style_data_row(ws2, row_num=r, col_start=2, col_end=last2, row_index=i)
    # re-apply ✓ styling after data-row styling (style_data_row overwrites fonts)
    for j, (rid, *_ ) in enumerate(roles):
        cell = ws2.cell(row=r, column=5 + j)
        if cell.value == "✓":
            cell.font = check_font
        cell.alignment = Alignment(horizontal="center", vertical="center")

tr2 = 5 + len(perms)
ws2.cell(row=tr2, column=2, value="تعداد دسترسی هر نقش")
for j, (rid, *_ ) in enumerate(roles):
    c = ws2.cell(row=tr2, column=5 + j, value=len(role_perms[rid]))
    c.alignment = Alignment(horizontal="center", vertical="center")
style_total_row(ws2, row_num=tr2, col_start=2, col_end=last2)
ws2.freeze_panes = "E5"
for col, w in {"B": 26, "C": 14, "D": 44}.items():
    ws2.column_dimensions[col].width = w
for j in range(n_roles):
    ws2.column_dimensions[get_column_letter(5 + j)].width = 11

# ---------------------------------------------------------------- Sheet 3
ws3 = wb.create_sheet("کاربران و نقش‌ها")
ws3.sheet_view.rightToLeft = True
h3 = ["حساب کاربری", "کد نقش", "نام نقش", "وضعیت"]
last3 = len(h3) + 1
setup_sheet(ws3, title="حساب‌های کاربری متصل به نقش‌ها", last_col=last3)
for i, h in enumerate(h3, 2):
    ws3.cell(row=4, column=i, value=h)
style_header_row(ws3, row_num=4, col_start=2, col_end=last3)
rows3 = sorted(((e, rc, rf, st) for (rc, rf), lst in user_roles.items() for (e, st) in lst))
for i, (email, rcode, rname, status) in enumerate(rows3):
    r = 5 + i
    for c, v in enumerate([email, rcode, rname, "فعال" if status == "active" else "—"], 2):
        ws3.cell(row=r, column=c, value=v)
    style_data_row(ws3, row_num=r, col_start=2, col_end=last3, row_index=i)
for col, w in {"B": 30, "C": 26, "D": 22, "E": 10}.items():
    ws3.column_dimensions[col].width = w
note3 = 5 + len(rows3) + 2
ws3.cell(row=note3, column=2, value="رمزهای عبور در این گزارش درج نشده است.")
ws3.cell(row=note3, column=2).font = font_caption()

wb.properties.creator = "Z.ai"
os.makedirs("/home/z/my-project/download", exist_ok=True)
wb.save(OUT)
print("saved:", OUT)
print("rows sheet2:", len(perms), "roles:", n_roles)
