/**
 * patch_favicon_payload.mjs — اصلاح href فاویکون داخل payload پرواز RSC
 * بایت‌های هدف: \"href\":\"/logo.svg\"  (بک‌اسلش + کوتیشن — فرار داده‌شده در رشتهٔ JS)
 */
import fs from "node:fs";

const FILE = "/home/z/my-project/public/site/index.html";
let c = fs.readFileSync(FILE, "utf8");

// مقدار واقعی بایت‌ها: backslash + quote  → در سورس JS: \\\"  (سه کاراکتر سورس → دو بایت)
const BS_Q = '\\"'; // backslash + quote (2 bytes)
const oldSeq = BS_Q + "/logo.svg" + BS_Q;
const newSeq = BS_Q + "/images/favicon-nec.png" + BS_Q;

const n = c.split(oldSeq).length - 1;
console.log("escaped \"/logo.svg\" byte-sequence occurrences:", n);
if (n > 0) {
  c = c.split(oldSeq).join(newSeq);
  fs.writeFileSync(FILE, c);
  console.log("patched ✓");
} else if (c.includes(newSeq)) {
  console.log("already patched");
} else {
  console.log("pattern not found — inspect manually");
}

const v = fs.readFileSync(FILE, "utf8");
console.log("verify escaped new:", v.includes(newSeq), "| stale /logo.svg:", v.includes("/logo.svg"));
