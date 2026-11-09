/**
 * fix_contact_info.mjs — به‌روزرسانی اطلاعات تماس و تیم موسسه
 *
 * ۱) کد پستی: ۱۵۸۹۶۷۳۵۱ → ۱۶۳۷۶۶۴۹۱۳
 *    (index.html فوتر + چانک 84e4c095c32ad3b2.js — رندر مجدد پس از hydration)
 * ۲) ساعات کاری: «شنبه تا پنجشنبه، ۸ صبح تا ۵ عصر» → «شنبه تا پنجشنبه، ساعت ۹ الی ۱۶»
 *    (index.html + چانک)؛ و «روزهای کاری ۸ تا ۱۷» → «روزهای کاری ۹ تا ۱۶» در help-methods.js
 * ۳) ترکیب مدیران: ۴ نفر قدیم → ۷ نفر جدید (هیئت‌مدیره/مدیران موسسه)
 *    (aside «تیم ما، بدون نقاب» در index.html + آرایهٔ t6 در چانک)
 *
 * Idempotent — پشتیبان در /tmp/contact-backup.
 */
import fs from "node:fs";

const ROOT = "/home/z/my-project/public/site";
const IDX = `${ROOT}/index.html`;
const CHUNK = `${ROOT}/_next/static/chunks/84e4c095c32ad3b2.js`;
const HELP = `${ROOT}/custom/help-methods.js`;
const BAK = "/tmp/contact-backup";
fs.mkdirSync(BAK, { recursive: true });

const OLD_POSTAL = "۱۵۸۹۶۷۳۵۱";
const NEW_POSTAL = "۱۶۳۷۶۶۴۹۱۳";

const OLD_HOURS = "شنبه تا پنجشنبه، ۸ صبح تا ۵ عصر";
const NEW_HOURS = "شنبه تا پنجشنبه، ساعت ۹ الی ۱۶";

const OLD_HELP_HOURS = "روزهای کاری ۸ تا ۱۷";
const NEW_HELP_HOURS = "روزهای کاری ۹ تا ۱۶";

/* --- تیم جدید (۷ مدیر، به ترتیب اعلام‌شده) --- */
const ROLE = "عضو هیئت‌مدیره";
const DETAIL = "مدیر موسسه خیریه نور احسان فاطمی";
const MEMBERS = [
  ["حیدر یدایی", "حی"],
  ["محمدرضا شکیبا", "مش"],
  ["فرج الله حسینی", "فا"],
  ["حسین صدری نیا", "حس"],
  ["محمد صدری نیا", "مس"],
  ["حسین یدایی", "حی"],
  ["فرهاد دانش مقدم", "فد"],
];

function replaceOnce(file, oldStr, newStr, label, allowMany = false) {
  let c = fs.readFileSync(file, "utf8");
  fs.writeFileSync(`${BAK}/${file.split("/").pop()}.bak`, c);
  if (c.includes(newStr)) { console.log(`${label}: already updated`); return; }
  const n = c.split(oldStr).length - 1;
  if (n === 0 || (n !== 1 && !allowMany)) throw new Error(`${label}: expected ${allowMany ? "≥1" : "1"} occurrence, found ${n}`);
  fs.writeFileSync(file, c.split(oldStr).join(newStr));
  console.log(`${label}: replaced ${n} occurrence(s) ✓`);
}

/* ---------- ۱ و ۲: کد پستی و ساعات کاری ---------- */
replaceOnce(IDX, OLD_POSTAL, NEW_POSTAL, "postal/index.html");
replaceOnce(CHUNK, OLD_POSTAL, NEW_POSTAL, "postal/chunk");
replaceOnce(IDX, OLD_HOURS, NEW_HOURS, "hours/index.html");
replaceOnce(CHUNK, OLD_HOURS, NEW_HOURS, "hours/chunk");
replaceOnce(HELP, OLD_HELP_HOURS, NEW_HELP_HOURS, "hours/help-methods", true);

/* ---------- ۳-الف: تیم در index.html ---------- */
let html = fs.readFileSync(IDX, "utf8");
if (!html.includes("حیدر یدایی")) {
  const intro = html.indexOf("اعضای هیئت‌مدیره و مدیران موسسه");
  if (intro < 0) throw new Error("team intro not found");
  const ulStart = html.indexOf('<ul class="flex flex-col gap-4">', intro);
  const ulEnd = html.indexOf("</ul>", ulStart) + "</ul>".length;
  const oldUl = html.slice(ulStart, ulEnd);
  fs.writeFileSync(`${BAK}/team-ul.bak`, oldUl);

  const LI = (name, initials) =>
    `<li class="flex items-center gap-3">` +
    `<span data-slot="avatar" class="relative flex size-8 shrink-0 overflow-hidden rounded-full h-11 w-11 border border-border">` +
    `<span data-slot="avatar-fallback" class="flex size-full items-center justify-center rounded-full bg-accent text-xs font-extrabold text-teal-800">${initials}</span></span>` +
    `<div class="min-w-0">` +
    `<p class="truncate text-[13px] font-bold">${name}</p>` +
    `<p class="text-[11px] font-medium text-teal-800">${ROLE}</p>` +
    `<p class="truncate text-[11px] text-muted-foreground">${DETAIL}</p>` +
    `</div></li>`;

  const newUl =
    `<ul class="flex flex-col gap-4">` +
    MEMBERS.map(([n, i]) => LI(n, i)).join("") +
    `</ul>`;
  html = html.slice(0, ulStart) + newUl + html.slice(ulEnd);
  fs.writeFileSync(IDX, html);
  console.log("team/index.html: 7 members written ✓");
} else {
  console.log("team/index.html: already updated");
}

/* ---------- ۳-ب: آرایهٔ تیم در چانک (t6) ---------- */
let chunk = fs.readFileSync(CHUNK, "utf8");
const newChunkArray =
  `t6=[` +
  MEMBERS.map(
    ([n]) => `{name:"${n}",role:"${ROLE}",detail:"${DETAIL}"}`,
  ).join(",") +
  `]`;

if (!chunk.includes("حیدر یدایی")) {
  const s = chunk.indexOf('t6=[{name:"دکتر محمدرضا حسینی"');
  if (s < 0) throw new Error("chunk team array t6 not found");
  const e = chunk.indexOf("]", s);
  fs.writeFileSync(`${BAK}/team-t6.bak`, chunk.slice(s, e + 1));
  chunk = chunk.slice(0, s) + newChunkArray + chunk.slice(e + 1);
  fs.writeFileSync(CHUNK, chunk);
  console.log("team/chunk: t6 array replaced ✓");
} else {
  console.log("team/chunk: already updated");
}

/* ---------- verify ---------- */
for (const [f, needles] of [
  [IDX, [NEW_POSTAL, NEW_HOURS, "حیدر یدایی", "فرهاد دانش مقدم"]],
  [CHUNK, [NEW_POSTAL, NEW_HOURS, "حیدر یدایی"]],
  [HELP, [NEW_HELP_HOURS]],
]) {
  const c = fs.readFileSync(f, "utf8");
  const bad = needles.filter((n) => !c.includes(n));
  const stale =
    c.includes("۱۵۸۹۶۷۳۵۱") || c.includes("۸ صبح تا ۵ عصر") ||
    c.includes("محمدرضا حسینی") || c.includes("لیلا رستمی") ||
    c.includes("وحید شریفی") || c.includes("فاطمه نجفی");
  console.log(`verify ${f.split("/").pop()}: ${bad.length || stale ? "❌ " + JSON.stringify({ bad, stale }) : "✓ clean"}`);
}
console.log("OK — backups in", BAK);
