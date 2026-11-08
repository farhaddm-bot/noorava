#!/usr/bin/env python3
"""Stage 0 inspection probe — Noor Ehsan Fatemi platform technical assessment.

Read-only probe. Collects: runtimes, repo state, services, database content,
local static mirror (public/site) markers, and live deployment markers.
No secrets are printed (only env var NAMES).
"""
import re
import socket
import sqlite3
import subprocess
import urllib.request
from pathlib import Path

ROOT = Path("/home/z/my-project")


def sh(cmd: str) -> str:
    try:
        return subprocess.run(cmd, shell=True, capture_output=True, text=True, timeout=30).stdout.strip()
    except Exception as e:  # noqa: BLE001
        return f"ERR {e}"


print("== runtimes ==")
print("node:", sh("node --version"))
print("bun:", sh("bun --version"))

print("\n== repo dotfiles ==")
for f in [".env", ".env.local", ".git", ".gitignore"]:
    print(f"{f}:", "EXISTS" if (ROOT / f).exists() else "absent")
env = ROOT / ".env"
if env.exists():
    keys = [l.split("=")[0] for l in env.read_text().splitlines() if "=" in l and not l.strip().startswith("#")]
    print(".env keys (names only):", keys)

print("\n== local services ==")
for port, name in [(5432, "postgres"), (6379, "redis"), (3000, "next app")]:
    s = socket.socket()
    s.settimeout(0.5)
    try:
        s.connect(("127.0.0.1", port))
        print(f"{name} (:{port}):", "OPEN")
    except Exception:
        print(f"{name} (:{port}):", "closed")
    finally:
        s.close()

print("\n== database (db/custom.db) ==")
try:
    c = sqlite3.connect(ROOT / "db/custom.db")
    tabs = [r[0] for r in c.execute("select name from sqlite_master where type='table'")]
    print("tables:", tabs)
    for t in tabs:
        if t.startswith("_"):
            continue
        try:
            print(f"  {t}:", c.execute(f'select count(*) from "{t}"').fetchone()[0], "rows")
        except Exception as e:  # noqa: BLE001
            print(f"  {t}: err {e}")
except Exception as e:  # noqa: BLE001
    print("db error:", e)

print("\n== local static mirror (public/site) ==")
site = ROOT / "public/site"
v = site.joinpath("VERSION").read_text(encoding="utf-8").strip() if site.joinpath("VERSION").exists() else "MISSING"
print("VERSION:", v)
h = site.joinpath("index.html").read_text(encoding="utf-8")
for pat, label in [
    (r'name="app-version" content="([^"]+)"', "app-version"),
    (r'name="app-build" content="([^"]+)"', "app-build"),
]:
    m = re.search(pat, h)
    print(f"{label}:", m.group(1) if m else "MISSING")
print("help-methods.css ref:", "/custom/help-methods.css" in h)
print("mobile-opt.css ref:", "/custom/mobile-opt.css" in h)
print("nav includes 'روش‌های کمک':", "روش‌های کمک" in h)
custom_dir = site / "custom"
print("custom/ files:", sorted(p.name for p in custom_dir.glob("*")) if custom_dir.exists() else "none")
imgs = list((site / "images").glob("*"))
print("images count:", len(imgs))

print("\n== live deployments ==")
for url in ["https://noor-ehsan-fatemi.space-z.ai", "https://noor-ehsan-fatemi-ksbe.zai-ai.site"]:
    print("--", url)
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        html = urllib.request.urlopen(req, timeout=25).read().decode("utf-8", "replace")
    except Exception as e:  # noqa: BLE001
        print("  fetch error:", e)
        continue

    def g(pat: str) -> str:
        m = re.search(pat, html)
        return m.group(1) if m else "MISSING"

    print("  app-version:", g(r'name="app-version" content="([^"]+)"'))
    print("  app-build:", g(r'name="app-build" content="([^"]+)"'))
    print("  help-methods.css ref:", "/custom/help-methods.css" in html)
    print("  mobile-opt.css ref:", "/custom/mobile-opt.css" in html)
    print("  nav includes 'روش‌های کمک':", "روش‌های کمک" in html)
    print("  bytes:", len(html))
