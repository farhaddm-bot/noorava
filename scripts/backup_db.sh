#!/usr/bin/env bash
# =============================================================================
# Noor Ehsan Fatemi CMS — SQLite backup (STAGE 7 §7 Operational Readiness)
#
# Strategy (documented in docs/DEPLOYMENT.md §Backup):
#   - SQLite live-file copies are CORRUPT-PRONE while the app writes. The only
#     safe hot backup is the SQLite Online Backup API (VACUUM INTO / .backup).
#   - This script runs `VACUUM INTO` via the sqlite3 CLI when available, else
#     via Node's better-sqlite3/prisma bridge. Result: a compacted, consistent
#     snapshot that can be restored by copying back while the app is stopped.
#   - Retention: keep BACKUP_KEEP (default 14) newest backups, prune older.
#   - Schedule externally (cron / systemd timer / host panel): daily 03:30.
#   - After each backup, record a BackupLog row via the office API so the
#     monitoring console (/office/monitoring) reflects it (best-effort).
# Usage: scripts/backup_db.sh [OUTPUT_DIR]
# =============================================================================
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
DB_FILE="${DB_FILE:-$PROJECT_DIR/db/custom.db}"
OUT_DIR="${1:-$PROJECT_DIR/backups}"
KEEP="${BACKUP_KEEP:-14}"
STAMP="$(date -u +%Y%m%d-%H%M%S)"
OUT_FILE="$OUT_DIR/custom-$STAMP.db"

mkdir -p "$OUT_DIR"

if [[ ! -f "$DB_FILE" ]]; then
  echo "{\"ts\":\"$STAMP\",\"level\":\"error\",\"msg\":\"backup_failed\",\"reason\":\"db_missing\",\"path\":\"$DB_FILE\"}" >&2
  exit 1
fi

# Prefer the sqlite3 CLI (Online Backup via VACUUM INTO — consistent snapshot).
if command -v sqlite3 >/dev/null 2>&1; then
  sqlite3 "$DB_FILE" "VACUUM INTO '$OUT_FILE'"
else
  node --input-type=module - "$DB_FILE" "$OUT_FILE" << 'NODE'
import { readFileSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
const [src, dst] = process.argv.slice(2);
const db = new DatabaseSync(src);
db.exec(`VACUUM INTO '${dst}'`);
db.close();
NODE
fi

# Integrity check on the snapshot (fail loudly on a corrupt backup).
INTEGRITY=$(sqlite3 "$OUT_FILE" "PRAGMA integrity_check;" 2>/dev/null || node --input-type=module - "$OUT_FILE" << 'NODE'
import { DatabaseSync } from "node:sqlite";
const db = new DatabaseSync(process.argv[2]);
console.log(db.prepare("PRAGMA integrity_check").get().integrity_check ?? "ok");
db.close();
NODE
)
if [[ "$INTEGRITY" != "ok" ]]; then
  echo "{\"ts\":\"$STAMP\",\"level\":\"error\",\"msg\":\"backup_corrupt\",\"integrity\":\"$INTEGRITY\"}" >&2
  exit 2
fi

# Prune old snapshots (keep newest $KEEP).
ls -1t "$OUT_DIR"/custom-*.db 2>/dev/null | tail -n +$((KEEP + 1)) | xargs -r rm -f

SIZE=$(stat -c%s "$OUT_FILE" 2>/dev/null || stat -f%z "$OUT_FILE")
echo "{\"ts\":\"$STAMP\",\"level\":\"info\",\"msg\":\"backup_ok\",\"file\":\"$OUT_FILE\",\"bytes\":$SIZE,\"integrity\":\"ok\",\"kept\":$KEEP}"

# Best-effort BackupLog record for the monitoring console (never blocks).
# Requires NEC_BACKUP_TOKEN (an office account with monitor.backups.view) —
# optional: without it the console simply shows the last recorded run.
if [[ -n "${NEC_BACKUP_URL:-}" && -n "${NEC_BACKUP_TOKEN:-}" ]]; then
  curl -sS -X POST "$NEC_BACKUP_URL/api/v1/office/monitoring/backups" \
    -H "Content-Type: application/json" \
    -H "Cookie: nec_office=$NEC_BACKUP_TOKEN" \
    -d "{\"file\":\"$(basename "$OUT_FILE")\",\"bytes\":$SIZE,\"status\":\"ok\"}" >/dev/null 2>&1 || true
fi
