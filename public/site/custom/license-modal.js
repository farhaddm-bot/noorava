/*!
 * license-modal.js — v1.4.1
 * موسسه خیریه نور احسان فاطمی — کارت «مجوز رسمی وزارت کشور» فوتر
 * ---------------------------------------------------------------
 * v1.4.1: تصحیح به درخواست موسسه — تاریخ تأسیس در مودال ۱۴۰۴ → ۱۴۰۱ (هم‌سو با متن «درباره ما» فوتر)
 * v1.4.0: به درخواست موسسه — مودال با اطلاعات کامل ثبت:
 *   موسسه خیریه نور احسان فاطمی
 *   شناسه ملی: ۱۴۰۱۲۰۴۷۳۰۸
 *   شماره ثبت: ۵۵۲۵۷
 *   تاریخ تأسیس: سال ۱۴۰۴
 *   نوع شرکت: موسسه غیر تجاری
 * v1.3.0: حذف دائمی تصویر سند؛ مودال متنی «شماره مجوز ۵۵۲۵۷»
 * v1.0.0: لایت‌باکس تصویر اصلی سند (منسوخ)
 * ---------------------------------------------------------------
 * - رویدادها واگذارشده (delegated) تا در برابر re-render پایدار باشند
 * - بستن: دکمهٔ ×، کلید Esc یا کلیک روی پس‌زمینه + قفل اسکرول بدنه
 */
(function () {
  'use strict';
  if (window.__necLicenseModal) return;
  window.__necLicenseModal = true;

  var VERSION = '1.4.1';
  var CARD_SELECTOR = 'a[aria-label^="مجوز رسمی وزارت کشور"]';

  /* استایل مودال — اسکلت .nec-lightbox از fatimiyeh-campaign.css */
  var CSS = [
    '.nec-lic-body{padding:28px 24px;display:flex;flex-direction:column;align-items:center;gap:12px;text-align:center;}',
    '.nec-lic-badge{width:56px;height:56px;border-radius:16px;display:flex;align-items:center;justify-content:center;',
    'background:#f0fdfa;border:1px solid #99f6e4;color:#0f766e;}',
    '.nec-lic-badge svg{width:28px;height:28px;}',
    '.nec-lic-org{font-size:17px;font-weight:800;color:#134e4a;}',
    '.nec-lic-rows{width:100%;max-width:320px;display:flex;flex-direction:column;gap:8px;}',
    '.nec-lic-row{display:flex;justify-content:space-between;align-items:center;gap:16px;',
    'font-size:13px;padding:7px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;}',
    '.nec-lic-row span{color:#64748b;font-weight:500;}',
    '.nec-lic-row b{color:#134e4a;font-weight:700;letter-spacing:.3px;}'
  ].join('');

  var style = document.createElement('style');
  style.setAttribute('data-nec-lic-modal', VERSION);
  style.textContent = CSS;
  document.head.appendChild(style);

  var ICON =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor"' +
    ' stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
    '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"></path>' +
    '<path d="m9 12 2 2 4-4"></path></svg>';

  function escHandler(e) { if (e.key === 'Escape') close(); }
  function close() {
    var lb = document.querySelector('[data-nec-lic-lb]');
    if (lb) lb.remove();
    delete document.body.dataset.necModalLock;
    document.removeEventListener('keydown', escHandler);
  }
  function openModal() {
    close();
    var lb = document.createElement('div');
    lb.className = 'nec-lightbox nec-lic-modal';
    lb.setAttribute('role', 'dialog');
    lb.setAttribute('aria-modal', 'true');
    lb.setAttribute('aria-label', 'مجوز رسمی وزارت کشور');
    lb.setAttribute('data-nec-lic-lb', VERSION);
    lb.innerHTML =
      '<div class="nec-lightbox-card">' +
        '<div class="nec-lightbox-head"><b>مجوز رسمی وزارت کشور</b>' +
          '<button type="button" class="nec-lightbox-close" aria-label="بستن">×</button></div>' +
        '<div class="nec-lightbox-body nec-lic-body">' +
          '<div class="nec-lic-badge">' + ICON + '</div>' +
          '<div class="nec-lic-org">موسسه خیریه نور احسان فاطمی</div>' +
          '<div class="nec-lic-rows">' +
            '<div class="nec-lic-row"><span>شناسه ملی</span><b>۱۴۰۱۲۰۴۷۳۰۸</b></div>' +
            '<div class="nec-lic-row"><span>شماره ثبت</span><b>۵۵۲۵۷</b></div>' +
            '<div class="nec-lic-row"><span>تاریخ تأسیس</span><b>سال ۱۴۰۱</b></div>' +
            '<div class="nec-lic-row"><span>نوع شرکت</span><b>موسسه غیر تجاری</b></div>' +
          '</div>' +
        '</div>' +
        '<div class="nec-lightbox-foot">برای بستن، دکمهٔ × یا پس‌زمینه را لمس کنید</div>' +
      '</div>';
    document.body.appendChild(lb);
    document.body.dataset.necModalLock = '1';
    lb.addEventListener('click', function (e) {
      if (e.target === lb || e.target.classList.contains('nec-lightbox-close')) close();
    });
    document.addEventListener('keydown', escHandler);
  }

  /* کلیک کارت مجوز → مودال اطلاعات ثبت (به‌جای پرش به #transparency) */
  document.addEventListener('click', function (e) {
    var card = e.target.closest && e.target.closest(CARD_SELECTOR);
    if (!card) return;
    e.preventDefault();
    openModal();
  });
})();
