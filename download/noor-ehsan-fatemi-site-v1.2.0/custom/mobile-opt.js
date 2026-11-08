/*!
 * mobile-opt.js — v1.1.0
 * موسسه خیریه نور احسان فاطمی — حالت فشردهٔ موبایل
 * ---------------------------------------------------------------
 * در موبایل (زیر ۷۶۸px) در سه بخش فقط ۳ آیتم اول نمایش داده می‌شود
 * و باقی آیتم‌ها با دکمهٔ «نمایش بیشتر» (طراحی‌شده هماهنگ با سایت)
 * به‌صورت مرحله‌ای باز می‌شوند:
 *   - پرونده‌های حمایتی: ۳ مورد + دکمهٔ باز/بسته (toggle)
 *   - فروشگاه: ۳ محصول، هر بار +۳؛ پس از اتمام موجودیِ بارگذاری‌شده،
 *     دکمهٔ اصلی «نمایش ۱۲ محصول بیشتر» سایت دوباره ظاهر می‌شود.
 *   - نظرات خیرین: ۳ نظر + دکمهٔ باز/بسته (toggle)
 * در دسکتاپ هیچ تغییری اعمال نمی‌شود.
 * ---------------------------------------------------------------
 * شخصی‌سازی: ثابت‌های LIM (تعداد اولیه) و BATCH (گام هر کلیک) را
 * در پایین فایل تغییر دهید.
 */
(function () {
  'use strict';
  if (window.__mcLoaded) return;
  window.__mcLoaded = true;

  var VERSION = '1.1.0';
  var LIM = 3;      // تعداد آیتم‌های نمایان در ابتدا
  var BATCH = 3;    // گام افزایش در هر کلیک (فروشگاه)
  var SHOP_TOTAL = 50;
  var INITIAL_LOADED = 12;

  var MQ = window.matchMedia('(max-width: 767px)');

  /* ---------- ابزارها ---------- */
  function fa(n) {
    return String(n).replace(/[0-9]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[+d]; });
  }
  function $(s, c) { return (c || document).querySelector(s); }
  function $$(s, c) {
    return Array.prototype.slice.call((c || document).querySelectorAll(s));
  }
  function elKids(g) {
    return Array.prototype.filter.call(g.children, function (n) { return n.nodeType === 1; });
  }

  var HEADS = {
    cases: /کمک شما دقیقاً/,
    shop: /هر محصول، یک پروندهٔ زندگی/,
    reviews: /اعتماد کردند/
  };
  var FALLBACK_SEL = {
    cases: '.xl\\:grid-cols-3',
    shop: '.xl\\:grid-cols-4',
    reviews: '.lg\\:grid-cols-4.gap-5'
  };
  var NOUN = { cases: 'پروندهٔ حمایتی', reviews: 'نظر' };

  function findGrid(sec) {
    var h = $$('h2').filter(function (x) { return HEADS[sec].test(x.textContent); })[0];
    if (h) {
      var section = h.closest('section');
      if (section) {
        var grids = $$('div.grid', section)
          .sort(function (a, b) { return b.children.length - a.children.length; });
        if (grids[0] && grids[0].children.length >= 3) return grids[0];
      }
    }
    return $(FALLBACK_SEL[sec]);
  }

  function shopLoadWrap() {
    /* دکمهٔ اصلی سایت: «نمایش ۱۲ محصول بیشتر» داخل div.mt-10.flex.justify-center */
    var btn = $$('button').filter(function (b) { return /محصول بیشتر/.test(b.textContent); })[0];
    return btn ? btn.closest('.mt-10.flex.justify-center') || btn.parentElement : null;
  }

  /* ---------- وضعیت ---------- */
  var S = {
    cases:   { grid: null, open: false, wrap: null, kids: -1, btn: null, t: null, b: null },
    reviews: { grid: null, open: false, wrap: null, kids: -1, btn: null, t: null, b: null },
    shop:    { grid: null, shown: LIM, wrap: null, kids: -1, btn: null, t: null, b: null }
  };

  var root = document.documentElement;

  function scrubShopClasses() {
    var cls = root.className.split(/\s+/).filter(function (c) {
      return !/^mc-n\d+$/.test(c);
    });
    root.className = cls.join(' ').trim();
  }

  /* ---------- دکمه ---------- */
  var CHEVRON = '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" ' +
    'stroke="currentColor" stroke-width="2.6" stroke-linecap="round" ' +
    'stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';

  function ensureBtn(sec) {
    var st = S[sec];
    if (!st.grid) return;
    if (st.wrap && st.wrap.isConnected && st.grid.compareDocumentPosition(st.wrap) & Node.DOCUMENT_POSITION_FOLLOWING) {
      return;
    }
    var wrap = document.createElement('div');
    wrap.className = 'mc-more';
    wrap.setAttribute('data-sec', sec);
    wrap.setAttribute('data-mc', VERSION);
    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'mc-btn';
    btn.setAttribute('aria-expanded', 'false');
    btn.innerHTML =
      '<span class="mc-ic">' + CHEVRON + '</span>' +
      '<span class="mc-t"></span>' +
      '<span class="mc-b"></span>';
    btn.addEventListener('click', function () { onMore(sec); });
    wrap.appendChild(btn);
    st.wrap = wrap;
    st.btn = btn;
    st.t = btn.querySelector('.mc-t');
    st.b = btn.querySelector('.mc-b');
    st.grid.parentNode.insertBefore(wrap, st.grid.nextSibling);
  }

  function setBtn(sec, text, badge, expanded, visible) {
    var st = S[sec];
    if (!st.btn) return;
    if (st.t.textContent !== text) st.t.textContent = text;
    if (st.b.textContent !== badge) st.b.textContent = badge;
    if (st.btn.getAttribute('aria-expanded') !== String(expanded)) {
      st.btn.setAttribute('aria-expanded', String(expanded));
    }
    st.wrap.style.display = visible ? '' : 'none';
  }

  function anim(sec) {
    var g = S[sec].grid;
    if (!g) return;
    g.classList.remove('mc-anim');
    void g.offsetWidth; /* reflow برای اجرای دوبارهٔ انیمیشن */
    g.classList.add('mc-anim');
  }

  /* ---------- اعمال وضعیت ---------- */
  function apply(sec) {
    var st = S[sec];
    var g = st.grid;
    if (!g || !g.isConnected) return;
    var k = elKids(g).length;
    st.kids = k;

    if (!MQ.matches) return;

    if (sec === 'shop') {
      scrubShopClasses();
      if (st.shown > LIM) root.classList.add('mc-n' + st.shown);
      var loaded = Math.min(k, SHOP_TOTAL);
      var lbWrap = shopLoadWrap();

      if (st.shown < loaded) {
        /* خودمان مدیریت می‌کنیم */
        var step = Math.min(BATCH, loaded - st.shown);
        root.classList.remove('mc-showload');
        root.classList.toggle('mc-partial', true);
        setBtn('shop',
          'نمایش ' + fa(step) + ' محصول بیشتر',
          fa(st.shown) + ' از ' + fa(SHOP_TOTAL),
          false, true);
      } else if (loaded < SHOP_TOTAL && lbWrap) {
        /* همهٔ بارگذاری‌شده‌ها نمایش داده شد؛ نوبت دکمهٔ اصلی سایت */
        root.classList.add('mc-showload');
        root.classList.remove('mc-partial');
        setBtn('shop', '', '', false, false);
      } else {
        /* همهٔ ۵۰ محصول نمایش داده شده */
        root.classList.remove('mc-showload', 'mc-partial');
        setBtn('shop', '', '', false, false);
      }
    } else {
      root.classList.toggle('mc-a-' + sec, st.open);
      var hidden = k - LIM;
      if (st.open) {
        setBtn(sec, 'نمایش کمتر', fa(k) + ' ' + NOUN[sec], true, true);
      } else if (hidden > 0) {
        setBtn(sec, 'نمایش ' + fa(hidden) + ' ' + NOUN[sec] + ' دیگر',
          fa(LIM) + ' از ' + fa(k), false, true);
      } else {
        setBtn(sec, '', '', false, false);
      }
    }
    anim(sec);
  }

  /* ---------- رویدادها ---------- */
  function onMore(sec) {
    var st = S[sec];
    if (sec === 'shop') {
      var loaded = elKids(st.grid).length;
      st.shown = Math.min(st.shown + BATCH, loaded);
    } else {
      st.open = !st.open;
      if (!st.open) {
        var r = st.grid.getBoundingClientRect();
        if (r.top < 0) {
          var h = $$('h2').filter(function (x) { return HEADS[sec].test(x.textContent); })[0];
          var section = h && h.closest('section');
          (section || st.grid).scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    }
    apply(sec);
  }

  /* ---------- همگام‌سازی با رندرهای React ---------- */
  var pending = null;
  function queue() {
    if (pending) return;
    pending = requestAnimationFrame(function () { pending = null; sync(); });
  }

  function sync() {
    ['cases', 'shop', 'reviews'].forEach(function (sec) {
      var st = S[sec];
      if (!st.grid || !st.grid.isConnected) st.grid = findGrid(sec);
      if (!st.grid) return;
      var k = elKids(st.grid).length;
      if (k !== st.kids && st.kids !== -1) {
        if (sec === 'shop') {
          if (k > st.kids && k > INITIAL_LOADED) {
            st.shown = k;           /* دکمهٔ اصلی سایت، محصول جدید بارگذاری کرد */
          } else {
            st.shown = LIM;         /* تغییر فیلتر تب‌ها → بازگشت به ۳ */
          }
        }
      }
      st.kids = k;
      ensureBtn(sec);
      apply(sec);
    });
  }

  var obs = new MutationObserver(queue);

  /* ---------- تغییر ویوپورت ---------- */
  function onMQ(e) {
    if (e.matches) {
      root.classList.add('mc');
    } else {
      var cls = root.className.split(/\s+/).filter(function (c) {
        return !(c === 'mc' || /^mc-(a-|s\d|partial|showload)/.test(c));
      });
      root.className = cls.join(' ').trim();
    }
    sync();
  }

  /* ---------- راه‌اندازی ---------- */
  function boot() {
    root.setAttribute('data-mc-version', VERSION);
    if (MQ.matches) root.classList.add('mc');
    sync();
    try { obs.observe(document.body, { childList: true, subtree: true }); } catch (e) {}
    if (MQ.addEventListener) MQ.addEventListener('change', onMQ);
    else if (MQ.addListener) MQ.addListener(onMQ);
  }

  if (document.readyState === 'complete') {
    setTimeout(boot, 700);
  } else {
    window.addEventListener('load', function () { setTimeout(boot, 700); });
  }
})();
