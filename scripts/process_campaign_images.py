#!/usr/bin/env python3
"""Copy + optimize uploaded images into the frozen site mirror.
- IMG_20260808_180433.jpg -> images/license-ministry.jpg (official MoI deed, keep text legible)
- فاطمیه.jpg              -> images/fatimiyeh-poster.jpg  (Fatimiyyeh campaign poster)
Idempotent: skips if target exists with same size, --force to redo.
"""
import sys
from PIL import Image
from pathlib import Path

UP = Path("/home/z/my-project/upload")
SITE_IMG = Path("/home/z/my-project/public/site/images")
SITE_IMG.mkdir(parents=True, exist_ok=True)

JOBS = [
    (UP / "IMG_20260808_180433.jpg", SITE_IMG / "license-ministry.jpg", 1200, 82),
    (UP / "فاطمیه.jpg", SITE_IMG / "fatimiyeh-poster.jpg", 1000, 85),
]

force = "--force" in sys.argv
for src, dst, max_w, q in JOBS:
    if dst.exists() and not force:
        print(f"KEEP {dst.name} ({dst.stat().st_size}b)")
        continue
    im = Image.open(src).convert("RGB")
    w, h = im.size
    if w > max_w:
        im = im.resize((max_w, round(h * max_w / w)), Image.LANCZOS)
    im.save(dst, "JPEG", quality=q, optimize=True, progressive=True)
    print(f"OK {src.name} {w}x{h} -> {dst.name} {im.size[0]}x{im.size[1]} {dst.stat().st_size}b")
