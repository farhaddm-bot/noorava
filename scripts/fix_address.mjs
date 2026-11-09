/**
 * fix_address.mjs — اصلاح آدرس دفتر موسسه در سه نقطهٔ سایت
 *
 * قدیم: تهران، خیابان کریم‌خان زند، خیابان خردمند شمالی، پلاک ۲۴، طبقه سوم
 * جدید: تهران، خیابان شریعتی، انتهای خیابان معلم، خیابان برادران شهید گوهری، پلاک ۱۷۷، طبقه دوم
 *
 * نقاط تغییر:
 *   1) index.html — فوتر، بخش «تماس با ما» (رندر سرور)
 *   2) _next/static/chunks/84e4c095c32ad3b2.js — ثابت tY (رندر مجدد پس از hydration)
 *   3) custom/help-methods.js — مودال «روش‌های کمک»، تحویل حضوری (۲ مورد)
 *
 * Idempotent — اجرای دوباره تغییری اعمال نمی‌کند. پشتیبان در /tmp.
 */
import fs from "node:fs";

const ROOT = "/home/z/my-project/public/site";
const BACKUP_DIR = "/tmp/address-backup";
fs.mkdirSync(BACKUP_DIR, { recursive: true });

const OLD_FULL = "تهران، خیابان کریم‌خان زند، خیابان خردمند شمالی، پلاک ۲۴، طبقه سوم";
const NEW_FULL = "تهران، خیابان شریعتی، انتهای خیابان معلم، خیابان برادران شهید گوهری، پلاک ۱۷۷، طبقه دوم";

const OLD_SHORT = "تهران، کریم‌خان زند، خیابان خردمند شمالی، پلاک ۲۴";
const NEW_SHORT = "تهران، خیابان شریعتی، انتهای خیابان معلم، خیابان برادران شهید گوهری، پلاک ۱۷۷";

const JOBS = [
  { file: `${ROOT}/index.html`, pairs: [[OLD_FULL, NEW_FULL]] },
  { file: `${ROOT}/_next/static/chunks/84e4c095c32ad3b2.js`, pairs: [[OLD_FULL, NEW_FULL]] },
  { file: `${ROOT}/custom/help-methods.js`, pairs: [[OLD_SHORT, NEW_SHORT]] },
];

for (const { file, pairs } of JOBS) {
  let content = fs.readFileSync(file, "utf8");
  fs.writeFileSync(`${BACKUP_DIR}/${file.split("/").pop()}.bak`, content);

  for (const [oldStr, newStr] of pairs) {
    if (content.includes(newStr)) { console.log(`${file}: already updated — skip`); continue; }
    const n = content.split(oldStr).length - 1;
    if (n === 0) throw new Error(`${file}: old address NOT FOUND`);
    content = content.split(oldStr).join(newStr);
    console.log(`${file}: replaced ${n} occurrence(s)`);
  }
  fs.writeFileSync(file, content);
}

// --- verify ---
for (const { file } of JOBS) {
  const c = fs.readFileSync(file, "utf8");
  const stale = c.includes("کریم‌خان") || c.includes("خردمند");
  console.log(`verify ${file}: ${stale ? "❌ STALE ADDRESS REMAINS" : "✓ clean"}`);
}
console.log("OK — backups in", BACKUP_DIR);
