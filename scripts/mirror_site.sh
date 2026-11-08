#!/bin/bash
# Mirror the live Next.js preview site into a publishable static folder
set -u
BASE="https://noor-ehsan-fatemi-ksbe.zai-ai.site"
OUT="/home/z/my-project/download/noor-ehsan-fatemi-site"
rm -rf "$OUT"
mkdir -p "$OUT"

dl() { # dl <remote-path> ; preserves directory structure under OUT
  local p="$1"
  local dest="$OUT$p"
  mkdir -p "$(dirname "$dest")"
  if [ -s "$dest" ]; then echo "SKIP $p"; return 0; fi
  if curl -sfL --max-time 90 --retry 2 "$BASE$p" -o "$dest"; then
    echo "OK   $p ($(wc -c < "$dest") bytes)"
  else
    echo "FAIL $p"; rm -f "$dest"; return 1
  fi
}

# 1) main page -> index.html
curl -sfL --max-time 90 --retry 2 "$BASE/" -o "$OUT/index.html" && echo "OK index.html ($(wc -c < "$OUT/index.html") bytes)" || { echo "FATAL: cannot download index"; exit 1; }

# 2) collect asset refs from html: /_next/..., /images/..., /logo.svg
refs_from() {
  grep -oE '(href|src)="[^"]+"' "$1" | sed -E 's/^[a-z]+="//; s/"$//' \
    | grep -E '^/(_next|images|logo\.svg|favicon)' | sort -u
}

ALL=$(refs_from "$OUT/index.html")
echo "--- initial refs ---"; echo "$ALL"

# 3) download loop (recursive: JS chunks may reference more chunks/media)
ROUND=0
while true; do
  ROUND=$((ROUND+1))
  for r in $ALL; do dl "$r" || true; done
  # scan every downloaded js/css for more /_next refs (fonts, chunks, media)
  FOUND=$(grep -rhoE '/_next/static/[a-zA-Z0-9/_.-]+' "$OUT/_next" 2>/dev/null | sort -u)
  ALL=$(printf '%s\n%s\n' "$ALL" "$FOUND" | sed '/^$/d' | sort -u)
  MISSING=0
  for r in $ALL; do [ -s "$OUT$r" ] || MISSING=$((MISSING+1)); done
  echo "--- round $ROUND done, refs total: $(echo "$ALL" | grep -c .), missing: $MISSING ---"
  [ "$MISSING" -eq 0 ] && break
  [ "$ROUND" -ge 4 ] && break
done

# 4) final check
echo "--- final check of all refs ---"
for r in $ALL; do
  [ -s "$OUT$r" ] && echo "HAVE $r" || echo "MISS $r"
done
echo "--- css url() refs ---"
grep -ohE 'url\([^)]+\)' "$OUT"/_next/static/chunks/*.css 2>/dev/null | sort -u | head -20
echo "--- tree ---"
find "$OUT" -type f | sed "s|$OUT/||" | sort
echo "--- total size ---"
du -sh "$OUT"
