/*!
 * license-modal.js — v1.0.0
 * نمایش تصویر اصلی «مجوز رسمی وزارت کشور»
 * ---------------------------------------------------------------
 * - بندانگشتیِ سند جایگزین آیکن landmark در کارت فوتر می‌شود
 *   (کارت: a[aria-label^="مجوز رسمی وزارت کشور"]).
 * - کلیک روی کارت → لایت‌باکس تصویر اصلی سند.
 * - رویدادها واگذارشده (delegated) تا در برابر re-render پایدار باشند؛
 *   جایگزینی بندانگشتی با همان الگوی خودترمیم panel-link v1.1.1
 *   (نشانگر data-nec-lic-thumb روی خود گره + سقف ۵۰ عملیات).
 */
(function () {
  'use strict';
  if (window.__necLicenseModal) return;
  window.__necLicenseModal = true;

  var VERSION = '1.0.0';
  var MAX_OPS = 50;
  var ops = 0;

  var CARD_SELECTOR = 'a[aria-label^="مجوز رسمی وزارت کشور"]';
  var IMG = '/images/license-ministry.jpg';

  function buildThumb() {
    var img = document.createElement('img');
    img.src = IMG;
    img.alt = 'تصویر مجوز رسمی وزارت کشور';
    img.className = 'nec-lic-thumb';
    img.setAttribute('data-nec-lic-thumb', VERSION);
    img.setAttribute('loading', 'lazy');
    return img;
  }

  /* جایگزینی آیکن svg کارت با بندانگشتی واقعی سند */
  function swapThumb(card) {
    if (!card || ops > MAX_OPS) return;
    if (card.querySelector('[data-nec-lic-thumb]')) return;
    var svg = card.querySelector('svg');
    if (!svg) return;
    card.setAttribute('data-nec-license-card', VERSION);
    svg.replaceWith(buildThumb());
    ops++;
  }

  function scan() {
    var cards = document.querySelectorAll(CARD_SELECTOR);
    for (var i = 0; i < cards.length; i++) swapThumb(cards[i]);
    if (ops > MAX_OPS && mo) mo.disconnect();
  }

  /* ---------- لایت‌باکس (استایل مشترک از fatimiyeh-campaign.css) ---------- */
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
        '<div class="nec-lightbox-body"><img src="' + IMG + '"' +
          ' alt="تصویر اصلی مجوز رسمی وزارت کشور — موسسه خیریه نور احسان فاطمی"/></div>' +
        '<div class="nec-lightbox-foot">تصویر اصلی سند رسمی؛ برای بستن، دکمهٔ × یا پس‌زمینه را لمس کنید</div>' +
      '</div>';
    document.body.appendChild(lb);
    document.body.dataset.necModalLock = '1';
    lb.addEventListener('click', function (e) {
      if (e.target === lb || e.target.classList.contains('nec-lightbox-close')) close();
    });
    document.addEventListener('keydown', escHandler);
  }

  /* کلیک کارت مجوز → مودال (به‌جای پرش به #transparency) */
  document.addEventListener('click', function (e) {
    var card = e.target.closest && e.target.closest(CARD_SELECTOR);
    if (!card) return;
    e.preventDefault();
    openModal();
  });

  if (document.readyState === 'complete') {
    requestAnimationFrame(scan);
  } else {
    window.addEventListener('load', function () { requestAnimationFrame(scan); });
  }

  var pending = false;
  var mo = new MutationObserver(function () {
    if (pending) return;
    pending = true;
    requestAnimationFrame(function () { pending = false; scan(); });
  });
  mo.observe(document.documentElement, { childList: true, subtree: true });
})();
