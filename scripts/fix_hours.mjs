/**
 * Task 4b — Working hours: "شنبه تا پنجشنبه، ساعت ۹ الی ۱۶" → "روزهای هفته، ساعت ۹ الی ۱۶"
 * Three-way sync rule (frozen mirror): index.html (SSR) + frozen chunk 84e4c095c32ad3b2.js
 * (hydration re-render source). custom/*.js contain no hours text (verified).
 * Idempotent: safe to re-run. Backups → /tmp/hours-backup/<ts>/
 */
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = "/home/z/my-project/public/site";
const FILES = ["index.html", "_next/static/chunks/84e4c095c32ad3b2.js"];
const OLD = "شنبه تا پنجشنبه، ساعت ۹ الی ۱۶";
const NEW = "روزهای هفته، ساعت ۹ الی ۱۶";

const ts = new Date().toISOString().replace(/[:.]/g, "-");
const backupDir = `/tmp/hours-backup/${ts}`;
mkdirSync(backupDir, { recursive: true });

let changed = 0;
for (const rel of FILES) {
  const p = join(ROOT, rel);
  const raw = readFileSync(p, "utf8");
  copyFileSync(p, join(backupDir, rel.replaceAll("/", "__")));

  if (raw.includes(NEW) && !raw.includes(OLD)) {
    console.log(`SKIP (already new): ${rel}`);
    continue;
  }
  const n = raw.split(OLD).length - 1;
  if (n === 0) {
    console.error(`FAIL: old string not found in ${rel}`);
    process.exit(1);
  }
  writeFileSync(p, raw.split(OLD).join(NEW), "utf8");
  changed += n;
  console.log(`REPLACED ${n}x: ${rel}`);
}

// Post-verify
let ok = true;
for (const rel of FILES) {
  const text = readFileSync(join(ROOT, rel), "utf8");
  const oldN = text.split(OLD).length - 1;
  const newN = text.split(NEW).length - 1;
  console.log(`VERIFY ${rel}: old=${oldN} new=${newN}`);
  if (oldN !== 0 || newN < 1) ok = false;
}
console.log(ok && changed > 0 ? "ALL_OK" : "CHECK_NEEDED");
