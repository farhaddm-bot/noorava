#!/usr/bin/env python3
"""
process_logo.py — پردازش لوگوی موسسه برای استفاده در سایت
ورودی: upload/LOGO FATEMI.jpg (886x1216)
خروجی:
  - public/site/images/logo-emblem.png   (512×512 — نشان کامل با هالهٔ نور و شاخه)
  - public/site/images/favicon-nec.png   (64×64 برای فاویکون)
نشان = بخش دایره‌ای لوگو (هلال + خوشنویسی + شاخه + دست + پرتوها) بدون سطر «موسسه خیریه…»
پس‌زمینه سفید حفظ می‌شود (سبک نشانِ گرد در قالب مربع گوشه‌گرد با حلقهٔ طلایی).
"""
from PIL import Image, ImageDraw, ImageFilter
import numpy as np

SRC = "/home/z/my-project/upload/LOGO FATEMI.jpg"
OUT_EMBLEM = "/home/z/my-project/public/site/images/logo-emblem.png"
OUT_FAVICON = "/home/z/my-project/public/site/images/favicon-nec.png"

img = Image.open(SRC).convert("RGB")
arr = np.array(img)

# --- جدا کردن بخش نشان: سطرهای بالای متن «موسسه خیریه» (متن از ~y=890 شروع می‌شود) ---
# پیدا کردن دقیق شروع متن پایین: اولین ردیف بعد از y=860 که پیکسل تیره دارد و تا انتهای عرض ادامه دارد
nonwhite = (arr < 235).any(axis=2)
# جستجوی شکاف افقی بزرگ بین نشان و متن پایین
row_density = nonwhite.sum(axis=1)
gap_start = None
for y in range(860, 1000):
    if row_density[y] < 3:
        gap_start = y
        break
print("gap after emblem at y =", gap_start)

emblem_arr = nonwhite[: gap_start - 2 if gap_start else 885, :]
ys, xs = np.where(emblem_arr)
top, bottom = ys.min(), ys.max()
left, right = xs.min(), xs.max()
print("emblem bbox:", left, top, right, bottom, "→", right - left, "x", bottom - top)

# برش با حاشیهٔ سفید متعادل برای مربع شدن
crop = img.crop((int(left), int(top), int(right) + 1, int(bottom) + 1))
side = max(crop.size)
pad = 14
square = Image.new("RGB", (side + pad * 2, side + pad * 2), (255, 255, 255))
square.paste(crop, (pad + (side - crop.width) // 2, pad + (side - crop.height) // 2))

# کمی شفاف‌سازی نرم لبه‌ها ( JPEG artefacts)
square = square.filter(ImageFilter.SMOOTH_MORE).filter(
    ImageFilter.UnsharpMask(radius=2, percent=60, threshold=3)
)

emblem512 = square.resize((512, 512), Image.LANCZOS)
emblem512.save(OUT_EMBLEM, "PNG", optimize=True)
print("saved:", OUT_EMBLEM, emblem512.size)

favicon = square.resize((64, 64), Image.LANCZOS)
favicon.save(OUT_FAVICON, "PNG", optimize=True)
print("saved:", OUT_FAVICON, favicon.size)
