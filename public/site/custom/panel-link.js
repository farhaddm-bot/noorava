/*!
 * panel-link.js — v1.1.2
 * موسسه خیریه نور احسان فاطمی — پیوند «ورود کاربر»
 * v1.1.2: عنوان دکمهٔ هدر → «ورود کاربر» (آیتم منوی موبایل بدون تغییر)
 * ---------------------------------------------------------------
 * دو محل درج:
 *   ۱) هدر دسکتاپ/موبایل: بعد از دکمهٔ «حامی شو» (در RTL، آخرین آیتمِ
 *      نمایانِ گروه اکشن‌ها = بالا سمت چپ صفحه).
 *   ۲) منوی موبایل (Sheet): هر بار منو باز شود، پیوند به انتهای nav منو
 *      اضافه می‌شود — هم‌سبک با لینک‌های همسایه.
 *
 * نکات فنی مهم:
 *  - سایت استاتیک فریزشده است و payload پرواز (RSC) هنگام hydration درخ
 *    را بازسازی می‌کند؛ درج باید پس از hydration و از طریق JS انجام شود.
 *  - نشانگرِ جلوگیری از درج تکراری (data-nec-panel-item) مستقیماً روی
 *    خودِ گرهٔ درج‌شده می‌نشیند (نه روی والد) — در غیر این صورت مسیر
 *    fallback باعث درج بی‌نهایت و قفل‌شدن صفحه می‌شد (باگ v1.1.0).
 *  - محدودیت ایمنی: بیش از ۵۰ درج واقعی → توقف کامل اسکریپت.
 *  - اسکن واکنش‌ها با rAF ضربه‌ای (debounce) انجام می‌شود.
 */
(function () {
  'use strict';
  if (window.__necPanelLink) return;
  window.__necPanelLink = true;

  var VERSION = '1.1.2';
  var MAX_INJECTS = 50;   /* سقف ایمنی در برابر حلقهٔ بی‌نهایت */
  var injects = 0;

  var CSS = [
    /* --- دکمهٔ هدر --- */
    '.nec-header-panel{border:1px solid #99f6e4;background:rgba(240,253,250,.7);color:#0f766e;',
    'box-shadow:0 1px 2px 0 rgba(0,0,0,.05);border-radius:12px;height:44px;padding-inline:12px;',
    'display:inline-flex;align-items:center;justify-content:center;gap:8px;white-space:nowrap;',
    'font-size:14px;font-weight:500;text-decoration:none;transition:all .15s ease;flex:none;}',
    '.nec-header-panel:hover,.nec-header-panel:focus-visible{background:#ccfbf1;border-color:#5eead4;',
    'box-shadow:0 4px 6px -1px rgba(15,118,110,.15);outline:none;}',
    '.nec-header-panel svg{width:16px;height:16px;flex:none;pointer-events:none;}',
    '@media (max-width:639px){.nec-header-panel{padding-inline:10px;}.nec-header-panel .nec-txt{display:none;}}',
    '@media (min-width:640px){.nec-header-panel .nec-txt{display:inline;}}',
    /* --- آیتم منوی موبایل — هم‌سبک با لینک‌های nav --- */
    '.nec-sheet-panel{display:flex;align-items:center;gap:10px;border-radius:12px;padding:12px 16px;',
    'font-size:14px;font-weight:600;color:#0f766e;text-decoration:none;background:#f0fdfa;',
    'border:1px solid #99f6e4;margin-top:8px;transition:all .15s ease;}',
    '.nec-sheet-panel:hover,.nec-sheet-panel:focus-visible{background:#ccfbf1;border-color:#5eead4;outline:none;}',
    '.nec-sheet-panel svg{width:18px;height:18px;flex:none;}',
    '.nec-sheet-panel .nec-panel-hint{margin-inline-start:auto;font-size:11px;font-weight:400;color:#64748b;}'
  ].join('');

  var ICON =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor"' +
    ' stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<rect width="18" height="11" x="3" y="11" rx="2" ry="2"></rect>' +
    '<path d="M7 11V7a5 5 0 0 1 10 0v4"></path><circle cx="12" cy="16" r="1"></circle></svg>';

  var LABEL = 'ورود به پنل سازمانی';      /* آیتم منوی موبایل */
  var HEADER_LABEL = 'ورود کاربر';        /* دکمهٔ هدر (بالا سمت چپ) */

  /* --- ۱) هدر: بعد از دکمهٔ «حامی شو» --- */
  function injectHeader() {
    if (document.querySelector('.nec-header-panel')) return;
    var header = document.querySelector('header');
    if (!header) return;
    var buttons = header.querySelectorAll('button');
    for (var i = 0; i < buttons.length; i++) {
      if (buttons[i].textContent.trim() === 'حامی شو') {
        var a = document.createElement('a');
        a.className = 'nec-header-panel';
        a.href = '/office';
        a.setAttribute('aria-label', HEADER_LABEL);
        a.title = HEADER_LABEL;
        a.setAttribute('data-nec-panel-item', VERSION);
        a.innerHTML = ICON + '<span class="nec-txt">ورود کاربر</span>';
        buttons[i].insertAdjacentElement('afterend', a);
        injects++;
        return;
      }
    }
  }

  /* --- ۲) منوی موبایل (Sheet): انتهای nav منو --- */
  function injectSheet(sheet) {
    if (!sheet || sheet.querySelector('[data-nec-panel-item]')) return;
    var nav = sheet.querySelector('nav');
    if (!nav) return;
    var a = document.createElement('a');
    a.className = 'nec-sheet-panel';
    a.href = '/office';
    a.setAttribute('aria-label', LABEL);
    a.setAttribute('data-nec-panel-item', VERSION);
    a.innerHTML =
      ICON +
      '<span>ورود به پنل سازمانی</span>' +
      '<span class="nec-panel-hint">کارکنان</span>';
    nav.appendChild(a);
    injects++;
  }

  function scan() {
    if (injects > MAX_INJECTS) { if (mo) mo.disconnect(); return; }
    injectHeader();
    var sheets = document.querySelectorAll('[data-slot="sheet-content"]');
    for (var i = 0; i < sheets.length; i++) injectSheet(sheets[i]);
  }

  var style = document.createElement('style');
  style.setAttribute('data-nec-panel-link', VERSION);
  style.textContent = CSS;
  document.head.appendChild(style);

  /* درج فقط پس از hydration — تا با بازسازی React تداخل/mismatch رخ ندهد */
  if (document.readyState === 'complete') {
    requestAnimationFrame(scan);
  } else {
    window.addEventListener('load', function () { requestAnimationFrame(scan); });
  }

  /* خودترمیمی با rAF-debounce: اگر React گره را حذف کند، دوباره درج می‌شود */
  var pending = false;
  var mo = new MutationObserver(function () {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () { pending = false; scan(); });
  });
  mo.observe(document.documentElement, { childList: true, subtree: true });
})();
