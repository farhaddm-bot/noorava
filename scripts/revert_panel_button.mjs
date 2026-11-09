/**
 * revert_panel_button.mjs — حذف دکمهٔ درج‌شدهٔ سمت سرور از index.html
 * دلیل: payload پرواز (RSC) هنگام hydration دکمه را پاک می‌کند و mismatch ایجاد می‌شود؛
 * درج دکمه به‌جای HTML استاتیک، با اسکریپت custom/panel-link.js انجام می‌شود.
 * تگ اسکریپت panel-link.js حفظ می‌شود.
 */
import fs from "node:fs";

const FILE = "/home/z/my-project/public/site/index.html";
let html = fs.readFileSync(FILE, "utf8");

const PANEL_BUTTON = `<a href="/office" data-slot="button" class="inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-all [&amp;_svg]:pointer-events-none [&amp;_svg:not([class*=&#x27;size-&#x27;])]:size-4 shrink-0 [&amp;_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] border border-teal-200 bg-teal-50/70 text-teal-900 shadow-xs hover:bg-teal-100 hover:border-teal-300 hover:shadow-md h-11 rounded-xl px-3 sm:px-4" aria-label="ورود به پنل سازمانی" title="ورود به پنل سازمانی"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-lock-keyhole h-4 w-4" aria-hidden="true"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path><circle cx="12" cy="16" r="1"></circle></svg><span class="hidden sm:inline">ورود به پنل</span></a>`;

if (html.includes(PANEL_BUTTON)) {
  html = html.replace(PANEL_BUTTON, "");
  console.log("server-side button removed from static HTML");
} else {
  console.log("no server-side button found — nothing to revert");
}

const RESTORED = `>حامی شو</button><button data-slot="sheet-trigger"`;
if (!html.includes(RESTORED)) throw new Error("header anchor not restored correctly!");
console.log("header anchor verified:", html.includes(RESTORED));

const SCRIPT_TAG = `<script defer src="/custom/panel-link.js"></script>`;
console.log("panel-link.js tag still present:", html.includes(SCRIPT_TAG));

fs.writeFileSync(FILE, html);
console.log("OK — size:", html.length);
