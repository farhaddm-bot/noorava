/** add_changelog_entry.mjs — ثبت نسخهٔ v1.2.1 (دکمهٔ ورود به پنل) در README آینه */
import fs from "node:fs";

const f = "/home/z/my-project/public/site/README-راهنمای-انتشار.md";
let md = fs.readFileSync(f, "utf8");

const entry = [
  "### v1.2.1 — ۱۴۰۴/۰۸/۱۸ (2026-11-09)",
  "**دکمهٔ «ورود به پنل سازمانی» در هدر صفحهٔ اصلی**",
  "- دکمهٔ «ورود به پنل» با آیکن قفل در هدر، بالا سمت چپ (RTL) — مسیر `/office`",
  "- در موبایل: نسخهٔ فشردهٔ آیکنی در هدر + آیتم «ورود به پنل سازمانی» در انتهای منوی موبایل",
  "- پیاده‌سازی با `custom/panel-link.js` (v1.1.1) — درج پس از hydration با ناظر DOM خودترمیم و سقف ایمنی؛ فایل اصلی سایت فریز باقی می‌ماند",
  "",
].join("\n");

if (md.includes("### v1.2.1")) {
  console.log("entry already present");
} else {
  if (!md.includes("### v1.2.0")) throw new Error("anchor v1.2.0 not found");
  md = md.replace("### v1.2.0", entry + "### v1.2.0");
  fs.writeFileSync(f, md);
  console.log("changelog v1.2.1 added");
}
