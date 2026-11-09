#!/usr/bin/env python3
"""Stage 0 (revised): extract navigation, sections, and form facts from the live
website HTML (fetched to /tmp/live_index.html) to ground WEBSITE_ANALYSIS.md.
Read-only; prints structured facts. No repository or website state is modified."""
import re, html, sys

src = open('/tmp/live_index.html', encoding='utf-8').read()

print("== <title> and meta description ==")
m = re.search(r'<title>(.*?)</title>', src, re.S)
print("title:", html.unescape(m.group(1)).strip() if m else None)
m = re.search(r'<meta name="description" content="(.*?)"', src)
print("description:", html.unescape(m.group(1)).strip()[:200] if m else None)
for k in ('app-version', 'app-build', 'theme-color'):
    m = re.search(rf'<meta name="{k}" content="(.*?)"', src)
    print(f"meta {k}:", m.group(1) if m else None)

print("\n== section ids ==")
print(sorted(set(re.findall(r'<(?:section|div|footer|header)[^>]*\bid="([^"]+)"', src)))[:40])

print("\n== headings (h1/h2, first 25) ==")
for tag, txt in re.findall(r'<h([12])[^>]*>(.*?)</h\1>', src, re.S)[:25]:
    txt = html.unescape(re.sub(r'<[^>]+>', '', txt)).strip()
    if txt:
        print(f"h{tag}: {txt[:90]}")

print("\n== anchors href -> text (unique, first 60) ==")
seen = set()
for href, txt in re.findall(r'<a[^>]*href="([^"]+)"[^>]*>(.*?)</a>', src, re.S):
    txt = html.unescape(re.sub(r'<[^>]+>', ' ', txt))
    txt = re.sub(r'\s+', ' ', txt).strip()
    key = (href, txt)
    if txt and key not in seen and len(txt) < 60:
        seen.add(key)
        print(f"{href}  =>  {txt}")
    if len(seen) >= 60:
        break

print("\n== buttons with text (unique, first 30) ==")
seen = set()
for txt in re.findall(r'<button[^>]*>(.*?)</button>', src, re.S):
    txt = html.unescape(re.sub(r'<[^>]+>', ' ', txt))
    txt = re.sub(r'\s+', ' ', txt).strip()
    if txt and txt not in seen and len(txt) < 50:
        seen.add(txt)
        print("-", txt)
    if len(seen) >= 30:
        break

print("\n== help-methods.js: form field names & constants ==")
try:
    js = open('/home/z/my-project/public/site/custom/help-methods.js', encoding='utf-8').read()
    for name in ('PHONE', 'PHONE_INTL', 'LIM', 'BATCH', 'STORAGE', 'nec-help'):
        for m in re.finditer(rf'{name}\s*[:=]\s*["\']?([\w\-/]*)["\']?', js):
            print(f"{name} = {m.group(1)}")
            break
    fields = sorted(set(re.findall(r'name="([^"]+)"', js)))
    print("form input names:", fields)
except FileNotFoundError:
    print("help-methods.js not found")

print("\n== external links (tel/mailto/whatsapp) ==")
print(sorted(set(re.findall(r'(?:href|action)="((?:tel|mailto|https?://wa\.me|https://api\.whatsapp)[^"]*)"', src)))[:15])
