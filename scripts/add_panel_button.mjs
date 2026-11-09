/**
 * add_panel_button.mjs — درج دکمهٔ «ورود به پنل سازمانی» در هدر صفحهٔ اصلی
 * موقعیت: گروه اکشن‌های هدر (سمت چپ در RTL) — بعد از «حامی شو»، قبل از منوی موبایل
 * Idempotent: اگر دکمه قبلاً درج شده باشد، دوباره درج نمی‌کند.
 */
import fs from "node:fs";

const FILE = "/home/z/my-project/public/site/index.html";
let html = fs.readFileSync(FILE, "utf8");

const PANEL_BUTTON = `<a href="/office" data-slot="button" class="inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-medium transition-all [&amp;_svg]:pointer-events-none [&amp;_svg:not([class*=&#x27;size-&#x27;])]:size-4 shrink-0 [&amp;_svg]:shrink-0 outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px] border border-teal-200 bg-teal-50/70 text-teal-900 shadow-xs hover:bg-teal-100 hover:border-teal-300 hover:shadow-md h-11 rounded-xl px-3 sm:px-4" aria-label="ورود به پنل سازمانی" title="ورود به پنل سازمانی"><svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="lucide lucide-lock-keyhole h-4 w-4" aria-hidden="true"><rect width="18" height="11" x="3" y="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path><circle cx="12" cy="16" r="1"></circle></svg><span class="hidden sm:inline">ورود به پنل</span></a>`;

const ANCHOR = `>حامی شو</button><button data-slot="sheet-trigger"`;
const INSERT_AFTER = `>حامی شو</button>`;
const SCRIPT_TAG = `<script defer src="/custom/panel-link.js"></script>`;
const END_BODY = `</body></html>`;

// --- 1. desktop header button (idempotent) ---
if (html.includes(`href="/office" data-slot="button"`)) {
  console.log("panel button already present — skip insert");
} else {
  const count = html.split(ANCHOR).length - 1;
  if (count !== 1) throw new Error(`anchor found ${count} times, expected 1`);
  html = html.replace(
    ANCHOR,
    `>حامی شو</button>${PANEL_BUTTON}<button data-slot="sheet-trigger"`,
  );
  console.log("desktop header button inserted");
}

// --- 2. mobile panel-link script tag (idempotent) ---
if (html.includes(SCRIPT_TAG)) {
  console.log("panel-link.js tag already present — skip");
} else {
  if (!html.endsWith(END_BODY)) throw new Error("unexpected file tail: " + html.slice(-40));
  html = html.slice(0, -END_BODY.length) + SCRIPT_TAG + END_BODY;
  console.log("mobile script tag appended");
}

fs.writeFileSync(FILE, html);
console.log("OK — index.html updated, size:", html.length);
