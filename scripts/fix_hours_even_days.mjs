/**
 * Task: working hours → "روزهای زوج، ساعت ۹ الی ۱۶" (even days 9–16)
 * Replaces ALL schedule phrasings for consistency across the three layers:
 *   1. index.html  (SSR footer)
 *   2. chunk 84e4c095c32ad3b2.js (hydration re-render source)
 *   3. custom/help-methods.js (help modal shorthand ×2)
 * Idempotent. Backups → /tmp/hours-backup-2/<ts>/
 */
import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = "/home/z/my-project/public/site";
const ts = new Date().toISOString().replace(/[:.]/g, "-");
const backupDir = `/tmp/hours-backup-2/${ts}`;
mkdirSync(backupDir, { recursive: true });

const RULES = [
  {
    files: ["index.html", "_next/static/chunks/84e4c095c32ad3b2.js"],
    subs: [
      { old: "روزهای هفته، ساعت ۹ الی ۱۶", neu: "روزهای زوج، ساعت ۹ الی ۱۶" },
      {
        old: "دفتر مرکزی موسسه روزهای کاری پذیرای بازدید خیرین است؛ کافی است از قبل هماهنگ کنید.",
        neu: "دفتر مرکزی موسسه روزهای زوج پذیرای بازدید خیرین است؛ کافی است از قبل هماهنگ کنید.",
      },
    ],
  },
  {
    files: ["custom/help-methods.js"],
    subs: [{ old: "پلاک ۱۷۷ — روزهای کاری ۹ تا ۱۶.", neu: "پلاک ۱۷۷ — روزهای زوج ۹ تا ۱۶." }],
  },
];

let fail = false;
for (const { files, subs } of RULES) {
  for (const rel of files) {
    const p = join(ROOT, rel);
    const raw = readFileSync(p, "utf8");
    copyFileSync(p, join(backupDir, rel.replaceAll("/", "__")));
    let text = raw;
    for (const { old, neu } of subs) {
      if (text.includes(neu) && !text.includes(old)) {
        console.log(`SKIP (already new): ${rel} :: ${old.slice(0, 30)}…`);
        continue;
      }
      const n = text.split(old).length - 1;
      if (n === 0) {
        console.error(`FAIL: not found in ${rel} :: ${old}`);
        fail = true;
        continue;
      }
      text = text.split(old).join(neu);
      console.log(`REPLACED ${n}x: ${rel} :: ${old.slice(0, 30)}…`);
    }
    writeFileSync(p, text, "utf8");
  }
}

// verify
for (const rel of [...new Set(RULES.flatMap((r) => r.files))]) {
  const t = readFileSync(join(ROOT, rel), "utf8");
  const stale = (t.match(/روزهای هفته|روزهای کاری/g) || []).length;
  const fresh = t.split("روزهای زوج").length - 1;
  console.log(`VERIFY ${rel}: stale=${stale} fresh(روزهای زوج)=${fresh}`);
  if (stale !== 0 || fresh < 1) fail = true;
}
console.log(fail ? "CHECK_NEEDED" : "ALL_OK");
