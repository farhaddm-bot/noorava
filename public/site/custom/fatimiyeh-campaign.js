/*!
 * fatimiyeh-campaign.js — v1.0.0
 * پویش توزیع بستهٔ معیشتی در ایام فاطمیه (۱۰۰ بسته × ۲٬۰۰۰٬۰۰۰ تومان)
 * ---------------------------------------------------------------
 * - سکشن «پویش» بلافاصله بعد از hero (قبل از سکشن آمار) درج می‌شود.
 * - درج فقط پس از hydration با همان الگوی panel-link v1.1.1:
 *     · نشانگر روی خودِ گرهٔ درج‌شده (data-nec-fatimiyeh)
 *     · اسکن rAF-ضربه‌ای، سقف ایمنی ۵۰ درج
 * - پوستر: لایت‌باکس بزرگ‌نمایی. شماره کارت: کپی با fallback. CTA:
 *   همان مودال «حامی شو» سایت را باز می‌کند.
 */
(function () {
  'use strict';
  if (window.__necFatimiyeh) return;
  window.__necFatimiyeh = true;

  var VERSION = '1.0.0';
  var MAX_INJECTS = 50;
  var injects = 0;

  var CARD_NO = '5041721113446505';

  function el(html) {
    var t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }

  /* ---------- سکشن پویش ---------- */
  function buildSection() {
    var s = el(
      '<section id="fatimiyeh" class="nec-fat-campaign" data-nec-fatimiyeh="' + VERSION + '"' +
      ' aria-label="پویش توزیع بسته معیشتی ایام فاطمیه">' +
        '<div class="nec-fat-band" aria-hidden="true"></div>' +
        '<div class="nec-fat-wrap">' +
          '<figure class="nec-fat-poster" data-nec-fatimiyeh role="button" tabindex="0"' +
            ' aria-label="مشاهده بزرگ‌نمایی پوستر پویش">' +
            '<img src="/images/fatimiyeh-poster.jpg" loading="lazy"' +
              ' alt="پوستر پویش توزیع بسته معیشتی در ایام فاطمیه — ۱۰۰ بسته به ارزش ۲٬۰۰۰٬۰۰۰ تومان"/>' +
            '<figcaption>برای بزرگ‌نمایی روی پوستر کلیک کنید</figcaption>' +
          '</figure>' +
          '<div class="nec-fat-body">' +
            '<span class="nec-fat-badge">پویش ویژه ایام فاطمیه</span>' +
            '<h2>پویش توزیع بسته معیشتی در ایام فاطمیه</h2>' +
            '<p class="nec-fat-lead">در ایام شهادت حضرت فاطمه معصومه (س)، به یاد بانوی مهربانی‌ها، ' +
              '۱۰۰ بستهٔ معیشتی کامل بین خانوارهای نیازمند توزیع می‌شود. ارزش هر بستهٔ معیشتی ' +
              '۲٬۰۰۰٬۰۰۰ تومان است و هر مشارکت، یک سبد کامل زندگی را به یک خانواده می‌رساند.</p>' +
            '<div class="nec-fat-stats">' +
              '<div><b>۱۰۰</b><span>بستهٔ معیشتی</span></div>' +
              '<div><b>۲٬۰۰۰٬۰۰۰</b><span>تومان ارزش هر بسته</span></div>' +
              '<div><b>۲۰۰٬۰۰۰٬۰۰۰</b><span>تومان هدف کل پویش</span></div>' +
            '</div>' +
            '<div class="nec-fat-card">' +
              '<div class="nec-fat-card-lab">کارت به کارت — بانک رسالت (شماره بدون خط تیره کپی می‌شود)</div>' +
              '<div class="nec-fat-card-num" dir="ltr">5041-7211-1344-6505</div>' +
              '<button type="button" class="nec-fat-copy" data-nec-fatimiyeh>کپی شماره کارت</button>' +
            '</div>' +
            '<div class="nec-fat-cta">' +
              '<button type="button" class="nec-fat-join" data-nec-fatimiyeh>کمک به این پویش</button>' +
              '<a class="nec-fat-more" href="#transparency">گزارش عملکرد موسسه</a>' +
            '</div>' +
            '<p class="nec-fat-note">پذیرش کمک نقدی و جنسی (مواد غذایی و بهداشتی) دارد؛ برای هماهنگی ' +
              'تعدادی از بسته‌ها با دفتر موسسه تماس بگیرید: ۰۹۳۸۲۲۱۲۱۹۷</p>' +
          '</div>' +
        '</div>' +
      '</section>'
    );
    return s;
  }

  /* درج بعد از hero: قبل از سکشن آمار، یا در نبودِ آن، بعد از #home */
  function injectSection() {
    if (document.querySelector('section.nec-fat-campaign')) return;
    var stats = document.querySelector('section[aria-label="آمار موسسه"]');
    if (stats) {
      stats.insertAdjacentElement('beforebegin', buildSection());
      injects++;
      return;
    }
    var hero = document.querySelector('section#home');
    if (hero) {
      hero.insertAdjacentElement('afterend', buildSection());
      injects++;
    }
  }

  /* ---------- لایت‌باکس ---------- */
  function openLightbox(src, alt, title, foot) {
    closeLightbox();
    var lb = el(
      '<div class="nec-lightbox" role="dialog" aria-modal="true" aria-label="' + title + '" data-nec-fatimiyeh-lb>' +
        '<div class="nec-lightbox-card">' +
          '<div class="nec-lightbox-head"><b>' + title + '</b>' +
            '<button type="button" class="nec-lightbox-close" aria-label="بستن">×</button></div>' +
          '<div class="nec-lightbox-body"><img src="' + src + '" alt="' + alt + '"/></div>' +
          '<div class="nec-lightbox-foot">' + foot + '</div>' +
        '</div>' +
      '</div>'
    );
    document.body.appendChild(lb);
    document.body.dataset.necModalLock = '1';
    lb.addEventListener('click', function (e) {
      if (e.target === lb || e.target.classList.contains('nec-lightbox-close')) closeLightbox();
    });
    document.addEventListener('keydown', escHandler);
  }
  function escHandler(e) { if (e.key === 'Escape') closeLightbox(); }
  function closeLightbox() {
    var lb = document.querySelector('[data-nec-fatimiyeh-lb]');
    if (lb) lb.remove();
    delete document.body.dataset.necModalLock;
    document.removeEventListener('keydown', escHandler);
  }

  /* ---------- کپی شماره کارت ---------- */
  function copyCard(btn) {
    var done = function () {
      var old = btn.textContent;
      btn.textContent = 'کپی شد';
      setTimeout(function () { btn.textContent = old; }, 1800);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(CARD_NO).then(done, function () { fallback(); });
    } else fallback();
    function fallback() {
      var ta = document.createElement('textarea');
      ta.value = CARD_NO;
      ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0;';
      document.body.appendChild(ta);
      ta.select();
      try { document.execCommand('copy'); done(); } catch (e) { /* noop */ }
      ta.remove();
    }
  }

  /* ---------- رویدادهای واگذارشده (پایدار در برابر re-render) ---------- */
  document.addEventListener('click', function (e) {
    var t;
    if ((t = e.target.closest('.nec-fat-poster'))) {
      openLightbox('/images/fatimiyeh-poster.jpg',
        'پوستر پویش توزیع بسته معیشتی در ایام فاطمیه',
        'پوستر پویش ایام فاطمیه',
        'توزیع ۱۰۰ بستهٔ معیشتی به ارزش هر بسته ۲٬۰۰۰٬۰۰۰ تومان در ایام فاطمیه');
    } else if ((t = e.target.closest('.nec-fat-copy'))) {
      copyCard(t);
    } else if ((t = e.target.closest('.nec-fat-join'))) {
      var btns = document.querySelectorAll('header button');
      for (var i = 0; i < btns.length; i++) {
        if (btns[i].textContent.trim() === 'حامی شو') { btns[i].click(); return; }
      }
      var anchor = document.querySelector('.nec-fat-card');
      if (anchor) anchor.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    var t = e.target.closest && e.target.closest('.nec-fat-poster');
    if (t) { e.preventDefault(); t.click(); }
  });

  /* ---------- اسکن + خودترمیمی (الگوی panel-link v1.1.1) ---------- */
  /* استایل‌ها از <link href="/custom/fatimiyeh-campaign.css"> در index.html می‌آیند */
  function scan() {
    if (injects > MAX_INJECTS) { if (mo) mo.disconnect(); return; }
    injectSection();
  }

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
