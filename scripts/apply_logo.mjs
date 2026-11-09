/**
 * apply_logo.mjs — جایگزینی نشان عمومی سایت با لوگوی واقعی موسسه
 *
 * نقاط تغییر:
 *  1) index.html — دو بلوک برند (هدر + فوتر): مربع فیروزه‌ای + آیکن قلب → نشان واقعی
 *     در قالب بج سفید گوشه‌گرد با حلقهٔ طلایی ظریف
 *  2) index.html — فاویکون: /logo.svg → /images/favicon-nec.png
 *  3) چانک 84e4c095c32ad3b2.js — JSX برند (پس از hydration، همهٔ نماهای موبایل/دسکتاپ)
 *  فایل تصویر قبلاً ساخته شده: public/site/images/logo-emblem.png + favicon-nec.png
 *
 * Idempotent — پشتیبان در /tmp/logo-backup.
 */
import fs from "node:fs";

const ROOT = "/home/z/my-project/public/site";
const IDX = `${ROOT}/index.html`;
const CHUNK = `${ROOT}/_next/static/chunks/84e4c095c32ad3b2.js`;
const BAK = "/tmp/logo-backup";
fs.mkdirSync(BAK, { recursive: true });

/* ---------- ۱) index.html — بلوک‌های برند ---------- */
let html = fs.readFileSync(IDX, "utf8");
fs.writeFileSync(`${BAK}/index.html.bak`, html);

const OLD_SPAN_RE =
  /<span class="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm"><svg [^>]*lucide-heart-handshake[^>]*>[\s\S]*?<\/svg><\/span>/g;

const NEW_IMG =
  '<img src="/images/logo-emblem.png" alt="نشان موسسه خیریه نور احسان فاطمی" class="h-10 w-10 rounded-xl object-contain bg-white ring-1 ring-amber-400/50 shadow-sm" width="40" height="40" loading="eager" decoding="async"/>';

if (html.includes("/images/logo-emblem.png")) {
  console.log("index.html: brand already updated");
} else {
  const count = (html.match(OLD_SPAN_RE) || []).length;
  if (count !== 2) throw new Error(`brand spans: expected 2, found ${count}`);
  html = html.replace(OLD_SPAN_RE, NEW_IMG);
  console.log("index.html: 2 brand blocks replaced ✓");
}

/* ---------- ۲) index.html — فاویکون ---------- */
const OLD_FAV = '<link rel="icon" href="/logo.svg"/>';
const NEW_FAV = '<link rel="icon" href="/images/favicon-nec.png"/>';
if (html.includes(OLD_FAV)) {
  html = html.replace(OLD_FAV, NEW_FAV);
  console.log("index.html: favicon updated ✓");
} else if (html.includes(NEW_FAV)) {
  console.log("index.html: favicon already updated");
} else {
  console.log("index.html: favicon link not found — skipped");
}
fs.writeFileSync(IDX, html);

/* ---------- ۳) چانک — JSX برند ---------- */
let chunk = fs.readFileSync(CHUNK, "utf8");
fs.writeFileSync(`${BAK}/84e4c095c32ad3b2.js.bak`, chunk);

const OLD_JSX =
  '(0,E.jsx)("span",{className:"flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm",children:(0,E.jsx)(M,{className:"h-5.5 w-5.5","aria-hidden":!0})})';
const NEW_JSX =
  '(0,E.jsx)("img",{src:"/images/logo-emblem.png",alt:"نشان موسسه خیریه نور احسان فاطمی",className:"h-10 w-10 rounded-xl object-contain bg-white ring-1 ring-amber-400/50 shadow-sm",width:40,height:40,loading:"eager",decoding:"async"})';

if (chunk.includes("/images/logo-emblem.png")) {
  console.log("chunk: brand already updated");
} else {
  const n = chunk.split(OLD_JSX).length - 1;
  if (n !== 1) throw new Error(`chunk brand JSX: expected 1, found ${n}`);
  chunk = chunk.replace(OLD_JSX, NEW_JSX);
  fs.writeFileSync(CHUNK, chunk);
  console.log("chunk: brand JSX replaced ✓");
}

/* ---------- verify ---------- */
const h = fs.readFileSync(IDX, "utf8");
const c = fs.readFileSync(CHUNK, "utf8");
console.log("verify index.html: emblem×2 =", (h.match(/logo-emblem\.png/g) || []).length,
  "| favicon:", h.includes("/images/favicon-nec.png"));
console.log("verify chunk: emblem =", (c.match(/logo-emblem\.png/g) || []).length);
console.log("OK — backups in", BAK);
