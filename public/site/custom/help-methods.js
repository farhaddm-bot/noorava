/*!
 * help-methods.js — v1.2.0
 * موسسه خیریه نور احسان فاطمی — بخش «روش‌های کمک» و مودال‌های مشارکت
 * ------------------------------------------------------------------
 * پنج روش کمک: کمک تخصصی، اهدای کالا، صدقه، فطریه و کفاره، قلک صدقه
 * - سکشن پس از هایدرِ ری‌اکت (hydration) به صفحه اضافه می‌شود
 *   (بین «نظرات خیرین» و بخش حامی‌گری ماهانه) — بدون دست‌زدن به DOM ری‌اکت
 * - صدقه و فطریه/کفاره از «همان درگاه پرداخت سایت» استفاده می‌کنند
 *   (از طریق window.__NEC_PAY که در چانک سایت پچ شده است)
 * - سایر فرم‌ها ثبت محلی + کد پیگیری + ارسال خلاصه با واتساپ/تماس
 * - درخواست‌ها در localStorage (کلید nec-help-requests-v1) نگه‌داری می‌شوند
 * ------------------------------------------------------------------
 */
(function () {
  'use strict';
  if (window.__hmLoaded) return;
  window.__hmLoaded = true;

  var VERSION = '1.2.0';
  var PHONE_FA = '۰۹۳۸۲۲۱۲۱۹۷';
  var PHONE = '09382212197';          // از فوتر سایت
  var PHONE_INTL = '989382212197';    // برای wa.me
  var LS_KEY = 'nec-help-requests-v1';

  /* ================= ابزارها ================= */
  function $(s, c) { return (c || document).querySelector(s); }
  function $$(s, c) { return Array.prototype.slice.call((c || document).querySelectorAll(s)); }
  function fa(n) { return String(n).replace(/[0-9]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[+d]; }); }
  function en(s) {
    return String(s == null ? '' : s)
      .replace(/[۰-۹]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'.indexOf(d); })
      .replace(/[٠-٩]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'.indexOf(d); });
  }
  function money(n) { try { return Number(n).toLocaleString('fa-IR'); } catch (e) { return fa(n); } }
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function uid() {
    var d = new Date();
    var jy = d.getFullYear() % 100;
    var p = function (x) { return (x < 10 ? '0' : '') + x; };
    var r = '';
    var CH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    for (var i = 0; i < 4; i++) r += CH[Math.floor(Math.random() * CH.length)];
    return 'NEC-' + p(jy) + p(d.getMonth() + 1) + p(d.getDate()) + '-' + r;
  }
  function loadRecs() {
    try { return JSON.parse(localStorage.getItem(LS_KEY) || '[]'); } catch (e) { return []; }
  }
  function saveRecord(rec) {
    try {
      var a = loadRecs();
      rec.at = new Date().toISOString();
      rec.v = VERSION;
      a.push(rec);
      if (a.length > 60) a = a.slice(-60);
      localStorage.setItem(LS_KEY, JSON.stringify(a));
    } catch (e) { /* حالت خصوصی مرورگر */ }
  }

  var ICONS = {
    skill: '<path d="M18 11V6a2 2 0 0 0-4 0v5"/><path d="M14 10V4a2 2 0 0 0-4 0v2"/><path d="M10 10.5V6a2 2 0 0 0-4 0v8"/><path d="M18 8a2 2 0 1 1 4 0v6a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15"/>',
    goods: '<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12"/><path d="m3.3 7 8.7 5 8.7-5"/>',
    sadaqah: '<path d="M11 15h2a2 2 0 1 0 0-4h-3c-.6 0-1.1.2-1.4.6L3 17"/><path d="m7 21 1.6-1.4c.3-.4.8-.6 1.4-.6h4c1.1 0 2.1-.4 2.8-1.2l4.6-4.4a2 2 0 0 0-2.75-2.91l-4.2 3.9"/><path d="m2 16 6 6"/><circle cx="16" cy="7" r="2"/><circle cx="19.5" cy="11.5" r="2"/>',
    fitr: '<path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/><path d="M20 3v4"/><path d="M22 5h-4"/>',
    bank: '<path d="M19 5c-1.5 0-2.8 1.4-3 2-3.5-1.5-11-.3-11 5 0 1.8 0 3 2 4.5V20h4v-2h3v2h4v-4c1-.5 1.7-1 2-2h2v-4h-2c0-1-.5-1.5-1-2V5z"/><path d="M2 9v1c0 1.1.9 2 2 2h1"/><circle cx="16" cy="11" r="1"/>',
    spark: '<path d="M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z"/><path d="M20 3v4"/><path d="M22 5h-4"/>',
    arrow: '<path d="M19 12H5"/><path d="m12 19-7-7 7-7"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    alert: '<circle cx="12" cy="12" r="10"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
    wa: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
    tel: '<path d="M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384"/>'
  };
  function svg(name, extra) {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ' + (extra || '') + '>' + ICONS[name] + '</svg>';
  }

  /* ================= تعریف روش‌های کمک ================= */
  var CARDS = [
    {
      id: 'skill', v: 'teal', tag: 'وقت و مهارت',
      title: 'کمک تخصصی',
      desc: 'پزشک هستید یا نجار؟ معلم، مشاور یا خیاط؟ تخصص خود را ثبت کنید تا در قالب ویزیت رایگان، آموزش یا خدمت حرفه‌ای به خانواده‌های تحت پوشش برسد.',
      cta: 'ثبت تخصص', free: 'حضوری یا دورکاری', icon: 'skill',
      mtitle: 'تخصص و وقت آزاد شما، دستِ نیازمند می‌شود'
    },
    {
      id: 'goods', v: 'sky', tag: 'کمک غیرنقدی',
      title: 'اهدای کالا',
      desc: 'لباس، وسایل منزل و آشپزخانه، تجهیزات الکترونیکی یا هر کالای سالمِ اضافی خانه‌تان را اهدا کنید؛ پیک خیریه از درب منزل دریافت می‌کند.',
      cta: 'اهدای کالا', free: 'دریافت از درب منزل', icon: 'goods',
      mtitle: 'کالای سالمِ اضافی خانه، نیاز یک خانوار'
    },
    {
      id: 'sadaqah', v: 'emerald', tag: 'کمک مالی مستمر',
      title: 'صدقه',
      desc: 'روزانه، هفتگی یا ماهانه، با هر مبلغی و با نیّت دلخواه؛ پرداخت آنلاین از درگاه موسسه و رسید رسمی پیامکی.',
      cta: 'پرداخت صدقه', free: 'رسید رسمی پیامکی', icon: 'sadaqah',
      mtitle: 'با هر مبلغ، مستمر یا یک‌باره'
    },
    {
      id: 'fitr', v: 'amber', tag: 'واجبات مالی',
      title: 'فطریه و کفاره',
      desc: 'فطریه، کفاره روزه و نذر را بر اساس تعداد نفرات محاسبه کنید و آنلاین بپردازید؛ مبلغ هر نفر طبق نظر مرجع تقلید شما قابل تنظیم است.',
      cta: 'محاسبه و پرداخت', free: 'محاسبهٔ خودکار', icon: 'fitr',
      mtitle: 'فطریه، کفاره و نذر — آنلاین و حساب‌شده'
    },
    {
      id: 'bank', v: 'rose', tag: 'پس‌انداز خرد',
      title: 'قلک صدقه',
      desc: 'قلک صدقه خیریه را در خانه یا مغازه بگذارید؛ خرده‌پول‌های روزانه را بریزید و وقتی پر شد خبر بدهید تا برای جمع‌آوری برویم.',
      cta: 'درخواست قلک', free: 'تحویل و جمع‌آوری رایگان', icon: 'bank',
      mtitle: 'قلک صدقه برای خانه‌ها و مغازه‌ها'
    }
  ];

  var VARS = {
    teal:    { c: '#0f766e', cl: '#99f6e4', tint: '#f0fdfa' },
    sky:     { c: '#0369a1', cl: '#bae6fd', tint: '#f0f9ff' },
    emerald: { c: '#047857', cl: '#a7f3d0', tint: '#ecfdf5' },
    amber:   { c: '#b45309', cl: '#fde68a', tint: '#fffbeb' },
    rose:    { c: '#be123c', cl: '#fecdd3', tint: '#fff1f2' }
  };

  var SKILLS = ['پزشک و کادر درمان', 'پرستار و مراقبت', 'داروساز', 'آموزش و تدریس', 'مشاور خانواده و روانشناس', 'نجار و صنایع چوب', 'برق و تأسیسات', 'ساختمان و بنّایی', 'خیاط و پوشاک', 'آشپز و پخت غذای نذری', 'گرافیک و تولید محتوا', 'حقوقی و وکالت', 'IT و کامپیوتر', 'رانندگی و حمل‌ونقل', 'آرایشگری و زیبایی', 'سایر تخصص'];

  var GOOD_TYPES = ['پوشاک', 'وسایل منزل و آشپزخانه', 'لوازم برقی و الکترونیکی', 'اسباب‌بازی', 'کتاب و لوازم‌تحریر', 'مواد غذایی بسته‌بندی‌شده', 'وسایل سلامت و توان‌بخشی', 'سایر'];

  var TIMES = ['صبح', 'ظهر', 'عصر', 'هر زمان'];

  var MODALS = {
    skill: {
      pay: false,
      fields: [
        { t: 'row', f: [
          { t: 'text', k: 'name', lab: 'نام و نام خانوادگی', req: true, ph: 'مثلاً زهرا محمدی' },
          { t: 'tel', k: 'phone', lab: 'شماره موبایل', req: true, ph: '09xxxxxxxxx' }
        ] },
        { t: 'sel', k: 'skill', lab: 'حوزه تخصص', req: true, opts: SKILLS },
        { t: 'ta', k: 'desc', lab: 'توضیح کوتاه دربارهٔ کمک تخصصی شما', req: true, ph: 'مثلاً: پزشک عمومی هستم و می‌توانم ماهی ۱۰ ویزیت رایگان در مطب یا به‌صورت اعزام انجام دهم.' },
        { t: 'chips', k: 'period', lab: 'دورهٔ کمک', opts: ['هفتگی', 'ماهانه', 'موردی / فصلی'], def: 'ماهانه' },
        { t: 'row', f: [
          { t: 'text', k: 'city', lab: 'شهر / منطقه', req: true, ph: 'مثلاً تهران — منطقه ۵' },
          { t: 'sel', k: 'time', lab: 'مناسب‌ترین زمان تماس', opts: TIMES, def: 'هر زمان' }
        ] },
        { t: 'info', icon: 'info', text: 'تخصص شما پس از بررسی کارشناسان، در سامانهٔ خدمات خیریه ثبت می‌شود و برای پرونده‌های مرتبط با شما هماهنگ می‌کنیم. هیچ هزینه‌ای از شما دریافت نمی‌شود.' }
      ],
      done: {
        title: 'درخواست همکاری تخصصی ثبت شد',
        sub: 'مشخصات شما در سامانهٔ مشارکت‌های مردمی خیریه ثبت شد.',
        next: [
          'کارشناس مشارکت‌های مردمی حداکثر تا ۲ روز کاری برای هماهنگی با شما تماس می‌گیرد.',
          'تخصص شما پس از تأیید، به پرونده‌های مرتبط معرفی می‌شود.',
          'کد پیگیری را نزد خود نگه دارید و در صورت نیاز به پیگیری، به همین کد استناد کنید.'
        ]
      }
    },
    goods: {
      pay: false,
      fields: [
        { t: 'row', f: [
          { t: 'text', k: 'name', lab: 'نام و نام خانوادگی', req: true, ph: 'مثلاً رضا کریمی' },
          { t: 'tel', k: 'phone', lab: 'شماره موبایل', req: true, ph: '09xxxxxxxxx' }
        ] },
        { t: 'multi', k: 'types', lab: 'نوع کالاها (چند مورد هم می‌توانید انتخاب کنید)', req: true, opts: GOOD_TYPES },
        { t: 'ta', k: 'desc', lab: 'شرح کالاها (نوع، تعداد و شرایط)', req: true, ph: 'مثلاً: ۲ کت زنانه تمیز، یک یخچال کارکردهٔ سالم، ۵ جعبه اسباب‌بازی سالم…' },
        { t: 'chips', k: 'cond', lab: 'وضعیت کلی کالاها', opts: ['نو', 'در حد نو', 'کارکرده سالم'], def: 'در حد نو' },
        { t: 'rads', k: 'method', lab: 'نحوهٔ تحویل', opts: [
          { v: 'پیک خیریه', b: 'دریافت از درب منزل', s: 'پیک موسسه در زمان هماهنگ‌شده مراجعه می‌کند (تهران و حومه).' },
          { v: 'ارسال با پست', b: 'ارسال با پست یا تیپاکس', s: 'پس از ثبت، کد رهگیری را برای ما ارسال کنید؛ هزینهٔ پست با ما.' },
          { v: 'تحویل حضوری', b: 'تحویل حضوری در دفتر موسسه', s: 'تهران، خیابان شریعتی، انتهای خیابان معلم، خیابان برادران شهید گوهری، پلاک ۱۷۷ — روزهای کاری ۸ تا ۱۷.' }
        ], def: 'پیک خیریه' },
        { t: 'ta', k: 'address', lab: 'آدرس و زمان مناسب برای دریافت', req: true, ph: 'مثلاً: تهران، سعادت‌آباد، خیابان … — عصرها تا ۲۱', cond: function (v) { return v.method === 'پیک خیریه'; } },
        { t: 'sel', k: 'time', lab: 'مناسب‌ترین زمان تماس', opts: TIMES, def: 'هر زمان' },
        { t: 'info', icon: 'info', text: 'کالاهای سالم و قابل استفاده پس از بازبینی، به خانوارهای تحت پوشش می‌رسد؛ مابقی به‌صورت مسئولانه بازیافت یا در فروشگاه خیریه به فروش می‌رسد و حاصلش خرج مددجویان می‌شود.' }
      ],
      done: {
        title: 'درخواست اهدای کالا ثبت شد',
        sub: 'فهرست کالاهای شما به واحد دریافت کمک‌های غیرنقدی اعلام شد.',
        next: [
          'برای هماهنگی زمان دریافت (یا راهنمای ارسال با پست) با شما تماس می‌گیریم.',
          'لطفاً کالاها را تمیز و بسته‌بندی‌شده تا زمان دریافت نگه دارید.',
          'اگر عجله دارید، همین حالا با شمارهٔ موسسه تماس بگیرید.'
        ]
      }
    },
    sadaqah: {
      pay: true,
      fields: [
        { t: 'amt', k: 'amount', lab: 'مبلغ صدقه', req: true, presets: [50000, 100000, 250000, 500000, 1000000, 2000000], min: 10000 },
        { t: 'chips', k: 'freq', lab: 'دورهٔ پرداخت', opts: ['یک‌بار', 'روزانه', 'هفتگی', 'ماهانه'], def: 'یک‌بار' },
        { t: 'sel', k: 'intent', lab: 'نیّت صدقه', opts: ['صدقه عمومی', 'سلامتی و شفای بیمار', 'رفع حاجت و گشایش کار', 'اموات و ایصال ثواب', 'سلامتی و طول عمر', 'نذر'], def: 'صدقه عمومی' },
        { t: 'row', f: [
          { t: 'text', k: 'name', lab: 'نام و نام خانوادگی', req: true, ph: 'نام پرداخت‌کننده' },
          { t: 'tel', k: 'phone', lab: 'شماره موبایل', req: true, ph: '09xxxxxxxxx', hint: 'رسید رسمی پرداخت به این شماره پیامک می‌شود.' }
        ] },
        { t: 'info', icon: 'info', text: 'پرداخت از طریق درگاه آزمایشی سایت انجام می‌شود و هیچ مبلغ واقعی کسر نمی‌شود. در نسخهٔ نهایی، درگاه بانکی موسسه جایگزین می‌گردد.' }
      ],
      titleFn: function (v) {
        return 'صدقه ' + (v.freq && v.freq !== 'یک‌بار' ? v.freq + ' — ' : '') + (v.intent || 'عمومی');
      }
    },
    fitr: {
      pay: true,
      fields: [
        { t: 'chips', k: 'kind', lab: 'نوع پرداخت', opts: ['فطریه', 'کفاره روزه', 'نذر و حبس'], def: 'فطریه' },
        { t: 'row-3', f: [
          { t: 'step', k: 'count', lab: 'تعداد نفرات', min: 1, max: 60, def: 4,
            labelFn: function (v) { return v.kind === 'کفاره روزه' ? 'تعداد روز' : 'تعداد نفرات'; },
            hideIf: function (v) { return v.kind === 'نذر و حبس'; } },
          { t: 'amt-plain', k: 'unit', lab: 'مبلغ هر نفر (تومان)', def: 100000,
            labelFn: function (v) { return v.kind === 'کفاره روزه' ? 'مبلغ هر روز (تومان)' : (v.kind === 'نذر و حبس' ? 'مبلغ نذر (تومان)' : 'مبلغ هر نفر (تومان)'); } }
        ] },
        { t: 'total', k: 'total',
          calc: function (v) {
            var unit = Math.max(0, parseInt(en(v.unit), 10) || 0);
            if (v.kind === 'نذر و حبس') return unit;
            var c = Math.max(0, parseInt(en(v.count), 10) || 0);
            return unit * c;
          } },
        { t: 'row', f: [
          { t: 'text', k: 'name', lab: 'نام و نام خانوادگی', req: true, ph: 'نام پرداخت‌کننده' },
          { t: 'tel', k: 'phone', lab: 'شماره موبایل', req: true, ph: '09xxxxxxxxx', hint: 'رسید رسمی پرداخت به این شماره پیامک می‌شود.' }
        ] },
        { t: 'info', icon: 'info', warn: true, text: 'مبلغ پیش‌فرض صرفاً نمونه است؛ مبلغ دقیق فطریه و کفاره را طبق نظر مرجع تقلید خود وارد کنید. این مبالغ در مصارف معیّنِ همان عنوان (فطریه/کفاره/نذر) هزینه می‌شود.' }
      ],
      titleFn: function (v, total) {
        if (v.kind === 'کفاره روزه') return 'کفاره روزه — ' + fa(v.count || 0) + ' روز';
        if (v.kind === 'نذر و حبس') return 'نذر و حبس';
        return 'فطریه — ' + fa(v.count || 0) + ' نفر';
      }
    },
    bank: {
      pay: false,
      fields: [
        { t: 'row', f: [
          { t: 'text', k: 'name', lab: 'نام و نام خانوادگی', req: true, ph: 'مثلاً مریم احمدی' },
          { t: 'tel', k: 'phone', lab: 'شماره موبایل', req: true, ph: '09xxxxxxxxx' }
        ] },
        { t: 'step', k: 'count', lab: 'تعداد قلک', min: 1, max: 10, def: 1 },
        { t: 'rads', k: 'method', lab: 'نحوهٔ دریافت قلک', opts: [
          { v: 'تحویل در محل', b: 'تحویل در محل من یا محل کار', s: 'پیک موسسه قلک را رایگان تحویل می‌دهد و پس از پر شدن برای جمع‌آوری مراجعه می‌کند.' },
          { v: 'دریافت از دفتر', b: 'دریافت حضوری از دفتر موسسه', s: 'تهران، خیابان شریعتی، انتهای خیابان معلم، خیابان برادران شهید گوهری، پلاک ۱۷۷ — روزهای کاری ۸ تا ۱۷.' }
        ], def: 'تحویل در محل' },
        { t: 'ta', k: 'address', lab: 'آدرس و زمان مناسب تحویل', req: true, ph: 'مثلاً: تهران، نارمک، خیابان … — بعدازظهرها', cond: function (v) { return v.method === 'تحویل در محل'; } },
        { t: 'steps', items: [
          { b: 'درخواست قلک', s: 'همین فرم را پر کنید؛ قلک‌ها رایگان به دستتان می‌رسد.' },
          { b: 'پس‌انداز روزانه', s: 'هر روز یا هر وقت خواستید، هر مبلغی که توانستید داخل قلک بریزید.' },
          { b: 'اعلام پر شدن قلک', s: 'با شمارهٔ ' + PHONE_FA + ' تماس بگیرید یا پیام دهید.' },
          { b: 'جمع‌آوری و ثبت', s: 'پیک موسسه مراجعه می‌کند؛ مبلغ با رسید ثبت و در گزارش شفافیت می‌آید.' }
        ] },
        { t: 'info', icon: 'info', text: 'قلک‌های صدقه مهر و شماره‌گذاری‌شدهٔ موسسه هستند؛ حاصل قلک‌ها صرف امور معیّن مددجویان می‌شود و در گزارش مالی شفافیت درج می‌گردد.' }
      ],
      done: {
        title: 'درخواست قلک صدقه ثبت شد',
        sub: 'قلک‌های شما به نوبت پیک اضافه شد.',
        next: [
          'پیک موسسه برای تحویل قلک در زمان هماهنگ‌شده مراجعه می‌کند.',
          'هر وقت قلک پر شد، با شمارهٔ ' + PHONE_FA + ' تماس بگیرید تا برای جمع‌آوری برویم.',
          'مبالغ جمع‌آوری‌شده با رسید ثبت و در گزارش شفافیت مالی درج می‌شود.'
        ]
      }
    }
  };

  /* ================= ساخت سکشن ================= */
  function buildSection() {
    var head =
      '<div class="hm-head">' +
        '<span class="hm-eyebrow">' + svg('spark') + 'علاوه بر کمک مالی</span>' +
        '<h2 class="hm-title">روش‌های <span class="hm-hl">کمک</span></h2>' +
        '<p class="hm-sub">هر کسی یک توان دارد: تخصص، کالای اضافی خانه، صدقهٔ مستمر، فطریه و کفاره یا حتی یک قلک صدقه. اینجا هر کمک، در مسیر درستِ خودش به دست افراد نیازمند می‌رسد.</p>' +
      '</div>';

    var cards = CARDS.map(function (c) {
      return (
        '<button type="button" class="hm-card" data-v="' + c.v + '" data-hm="' + c.id + '" aria-haspopup="dialog">' +
          '<div class="hm-card-top">' +
            '<span class="hm-ico">' + svg(c.icon) + '</span>' +
            '<span class="hm-tag">' + c.tag + '</span>' +
          '</div>' +
          '<h3>' + c.title + '</h3>' +
          '<p>' + c.desc + '</p>' +
          '<div class="hm-card-foot">' +
            '<span class="hm-cta">' + c.cta + svg('arrow') + '</span>' +
            '<span class="hm-free">' + svg('check') + c.free + '</span>' +
          '</div>' +
        '</button>'
      );
    }).join('');

    var sec = document.createElement('section');
    sec.id = 'help-methods';
    sec.className = 'py-16 md:py-24';
    sec.setAttribute('aria-labelledby', 'hm-title');
    sec.innerHTML =
      '<div class="hm-wrap">' + head +
        '<div class="hm-grid hm-pre">' + cards + '</div>' +
        '<p class="hm-note">پرداخت‌های صدقه، فطریه و کفاره از <b>درگاه پرداخت موسسه</b> انجام می‌شود و رسید رسمی پیامک می‌گردد. برای هماهنگی کمک‌های حضوری و دریافت قلک، با شمارهٔ <b dir="ltr">' + PHONE_FA + '</b> در ارتباط باشید.</p>' +
      '</div>';

    // جای درج: قبل از بخش «حامی‌گری ماهانه» (fallback: قبل از #faq، سپس انتهای main)
    var anchor = null;
    var secs = $$('main > section');
    for (var i = 0; i < secs.length; i++) {
      if (secs[i].textContent.indexOf('حامی‌گری ماهانه') !== -1) { anchor = secs[i]; break; }
    }
    if (!anchor) anchor = $('#faq');
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(sec, anchor);
    else {
      var main = $('main') || document.body;
      main.appendChild(sec);
    }

    // انیمیشن ورود هنگام دیده‌شدن
    var grid = $('.hm-grid', sec);
    if ('IntersectionObserver' in window) {
      var io = new IntersectionObserver(function (es) {
        es.forEach(function (e) {
          if (e.isIntersecting) {
            grid.classList.remove('hm-pre');
            grid.classList.add('hm-in');
            io.disconnect();
          }
        });
      }, { threshold: 0.12 });
      io.observe(grid);
    } else {
      grid.classList.remove('hm-pre');
      grid.classList.add('hm-in');
    }

    // کلیک کارت‌ها
    $$('.hm-card', sec).forEach(function (btn) {
      btn.addEventListener('click', function () { openPanel(btn.getAttribute('data-hm')); });
    });
    return sec;
  }

  /* ================= ناوبری ================= */
  function navLinkClass(sample) {
    return (sample && sample.className) || 'rounded-lg px-3 py-2 text-sm font-medium text-foreground/80 transition-colors hover:bg-accent hover:text-accent-foreground';
  }
  function ensureNav() {
    var navs = $$('nav');
    for (var i = 0; i < navs.length; i++) {
      try { ensureNavIn(navs[i]); } catch (e) { /* هر منو مستقل */ }
    }
  }
  function ensureNavIn(nav) {
    if (!nav || !nav.querySelector) return;
    if (nav.querySelector('a[href="#help-methods"]')) return; // قبلاً اضافه شده
    var faq = nav.querySelector('a[href="#faq"]');
    var trans = nav.querySelector('a[href="#transparency"]');
    if (!faq && !trans) return; // منوی مرتبط نیست
    var ref = trans || faq; // محل مرجع برای جای‌گذاری
    if (ref.parentNode === nav) {
      var a = document.createElement('a');
      a.href = '#help-methods';
      a.textContent = 'روش‌های کمک';
      a.className = navLinkClass(ref);
      nav.insertBefore(a, trans ? ref.nextSibling : ref);
    } else {
      // ساختار تودرتو (مثل li در فوتر): کل ظرف لینک مرجع کپی می‌شود
      var wrap = ref.parentNode.cloneNode(true);
      var links = wrap.querySelectorAll('a');
      for (var j = 1; j < links.length; j++) links[j].parentNode.removeChild(links[j]);
      var link = links[0];
      link.setAttribute('href', '#help-methods');
      link.textContent = 'روش‌های کمک';
      ref.parentNode.parentNode.insertBefore(wrap, ref.parentNode.nextSibling);
    }
  }

  /* ================= مودال ================= */
  var overlay = null, panel = null, curId = null, vals = null, lastFocus = null;

  function ensureOverlay() {
    if (overlay) return;
    overlay = document.createElement('div');
    overlay.className = 'hm-overlay';
    overlay.style.display = 'none';
    overlay.innerHTML = '<div class="hm-panel" role="dialog" aria-modal="true"><div class="hm-shell"></div></div>';
    document.body.appendChild(overlay);
    panel = $('.hm-panel', overlay);

    overlay.addEventListener('mousedown', function (e) { if (e.target === overlay) closeModal(); });
    document.addEventListener('keydown', function (e) {
      if (!overlay || overlay.style.display === 'none') return;
      if (e.key === 'Escape') { closeModal(); return; }
      if (e.key === 'Tab') trapTab(e);
    });
  }

  function trapTab(e) {
    var f = $$('button, [href], input, select, textarea', panel).filter(function (n) {
      return !n.disabled && n.offsetParent !== null;
    });
    if (!f.length) return;
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && document.activeElement === first) { last.focus(); e.preventDefault(); }
    else if (!e.shiftKey && document.activeElement === last) { first.focus(); e.preventDefault(); }
  }

  function openPanel(id) {
    var m = MODALS[id];
    if (!m) return;
    var card = CARDS.filter(function (c) { return c.id === id; })[0];
    ensureOverlay();
    lastFocus = document.activeElement;
    curId = id;
    vals = {};
    renderForm(card, m);
    overlay.style.display = 'flex';
    document.documentElement.classList.add('hm-lock');
    if (window.innerWidth >= 640) {
      var first = $('input, select, textarea', panel);
      if (first) setTimeout(function () { try { first.focus({ preventScroll: true }); } catch (e) {} }, 320);
    }
  }

  function closeModal(instant) {
    if (!overlay) return;
    overlay.style.display = 'none';
    document.documentElement.classList.remove('hm-lock');
    curId = null;
    if (lastFocus && lastFocus.focus) { try { lastFocus.focus({ preventScroll: true }); } catch (e) {} }
  }

  function shellHeadHtml(card, m) {
    return '<div class="hm-mhead">' +
      '<span class="hm-ico">' + svg(card.icon) + '</span>' +
      '<span class="hm-mtitle"><strong>' + card.title + '</strong><span>' + esc(card.mtitle) + '</span></span>' +
      '<button type="button" class="hm-x" aria-label="بستن">' + svg('x') + '</button>' +
    '</div>';
  }

  /* ---------- رندر فرم از اسکیمای فیلدها ---------- */
  function fieldHtml(f) {
    var h = '';
    switch (f.t) {
      case 'row':
      case 'row-3':
        h += '<div class="' + (f.t === 'row' ? 'hm-row' : 'hm-row-3') + '" data-row>' + f.f.map(fieldHtml).join('') + '</div>';
        break;
      case 'text':
        h += '<div class="hm-f" data-fk="' + f.k + '"><label>' + f.lab + (f.req ? ' <span class="hm-req">*</span>' : '') + '</label>' +
             '<input type="text" data-k="' + f.k + '" placeholder="' + esc(f.ph || '') + '" autocomplete="off">' +
             errHtml() + (f.hint ? '<span class="hm-hint">' + f.hint + '</span>' : '') + '</div>';
        break;
      case 'tel':
        h += '<div class="hm-f" data-fk="' + f.k + '"><label>' + f.lab + (f.req ? ' <span class="hm-req">*</span>' : '') + '</label>' +
             '<input type="tel" dir="ltr" inputmode="tel" data-k="' + f.k + '" placeholder="' + esc(f.ph || '09xxxxxxxxx') + '" autocomplete="tel" style="text-align:right">' +
             errHtml() + (f.hint ? '<span class="hm-hint">' + f.hint + '</span>' : '') + '</div>';
        break;
      case 'ta':
        h += '<div class="hm-f" data-fk="' + f.k + '"><label>' + f.lab + (f.req ? ' <span class="hm-req">*</span>' : '') + '</label>' +
             '<textarea data-k="' + f.k + '" placeholder="' + esc(f.ph || '') + '"></textarea>' +
             errHtml() + '</div>';
        break;
      case 'sel':
        h += '<div class="hm-f" data-fk="' + f.k + '"><label>' + f.lab + (f.req ? ' <span class="hm-req">*</span>' : '') + '</label>' +
             '<select data-k="' + f.k + '">' + f.opts.map(function (o) {
               return '<option' + (o === f.def ? ' selected' : '') + '>' + o + '</option>';
             }).join('') + '</select>' + errHtml() + '</div>';
        break;
      case 'chips':
        h += '<div class="hm-f" data-fk="' + f.k + '"><span class="hm-lab">' + f.lab + (f.req ? ' <span class="hm-req">*</span>' : '') + '</span>' +
             '<div class="hm-chips" data-k="' + f.k + '">' + f.opts.map(function (o) {
               return '<button type="button" class="hm-chip" aria-pressed="' + (o === f.def ? 'true' : 'false') + '">' + o + '</button>';
             }).join('') + '</div>' + errHtml() + '</div>';
        break;
      case 'multi':
        h += '<div class="hm-f" data-fk="' + f.k + '"><span class="hm-lab">' + f.lab + (f.req ? ' <span class="hm-req">*</span>' : '') + '</span>' +
             '<div class="hm-chips" data-k="' + f.k + '">' + f.opts.map(function (o) {
               return '<button type="button" class="hm-chip" aria-pressed="false">' + o + '</button>';
             }).join('') + '</div>' + errHtml() + '</div>';
        break;
      case 'amt':
        h += '<div class="hm-f" data-fk="' + f.k + '"><span class="hm-lab">' + f.lab + (f.req ? ' <span class="hm-req">*</span>' : '') + '</span>' +
             '<div class="hm-amts">' + f.presets.map(function (p, i) {
               return '<button type="button" class="hm-amt' + (i === 1 ? ' is-on' : '') + '" data-amt="' + p + '">' + money(p) + '</button>';
             }).join('') + '</div>' +
             '<div class="hm-amt-wrap"><input type="text" inputmode="numeric" data-k="' + f.k + '" placeholder="مبلغ دلخواه" autocomplete="off"><span class="hm-unit">تومان</span></div>' +
             errHtml() + '</div>';
        break;
      case 'amt-plain':
        h += '<div class="hm-f" data-fk="' + f.k + '"><label data-lab>' + (f.labelFn ? f.labelFn(vals) : f.lab) + (f.req ? ' <span class="hm-req">*</span>' : '') + '</label>' +
             '<div class="hm-amt-wrap"><input type="text" inputmode="numeric" data-k="' + f.k + '" autocomplete="off"><span class="hm-unit">تومان</span></div>' +
             errHtml() + '</div>';
        break;
      case 'step':
        h += '<div class="hm-f" data-fk="' + f.k + '"><label data-lab>' + (f.labelFn ? f.labelFn(vals) : f.lab) + '</label>' +
             '<div class="hm-step"><button type="button" data-dec aria-label="کاهش">−</button>' +
             '<span class="hm-step-v" data-v>۰</span>' +
             '<button type="button" data-inc aria-label="افزایش">+</button></div>' + errHtml() + '</div>';
        break;
      case 'rads':
        h += '<div class="hm-f" data-fk="' + f.k + '"><span class="hm-lab">' + f.lab + (f.req ? ' <span class="hm-req">*</span>' : '') + '</span>' +
             '<div class="hm-rads" data-k="' + f.k + '">' + f.opts.map(function (o) {
               return '<div class="hm-rad' + (o.v === f.def ? ' is-on' : '') + '" role="radio" aria-checked="' + (o.v === f.def) + '" tabindex="0" data-val="' + esc(o.v) + '">' +
                 '<span class="hm-dot"></span><div><b>' + o.b + '</b><small>' + o.s + '</small></div></div>';
             }).join('') + '</div>' + errHtml() + '</div>';
        break;
      case 'info':
        h += '<div class="hm-info' + (f.warn ? ' warn' : '') + '">' + svg(f.warn ? 'alert' : 'info') + '<span>' + f.text + '</span></div>';
        break;
      case 'steps':
        h += '<div class="hm-f"><span class="hm-lab">قلک صدقه چطور کار می‌کند؟</span><div class="hm-steps">' +
             f.items.map(function (it, i) {
               return '<div class="hm-step-i"><span class="hm-n">' + fa(i + 1) + '</span><div><b>' + it.b + '</b><span>' + it.s + '</span></div></div>';
             }).join('') + '</div></div>';
        break;
      case 'total':
        h += '<div class="hm-f" data-fk="total"><div class="hm-total" data-total><span>مبلغ قابل پرداخت</span><b data-tv>۰ تومان</b></div>' + errHtml() + '</div>';
        break;
    }
    return h;
  }
  function errHtml(msg) {
    return '<span class="hm-err">' + svg('alert') + '<em style="font-style:normal">' + (msg || '') + '</em></span>';
  }

  function renderForm(card, m) {
    var body = '';
    m.fields.forEach(function (f) { body += fieldHtml(f); });

    var btnTxt = m.pay ? 'ادامه و پرداخت آنلاین' : card.cta;
    $('.hm-shell', panel).innerHTML =
      shellHeadHtml(card, m) +
      '<div class="hm-mbody">' + body + '</div>' +
      '<div class="hm-mfoot">' +
        '<button type="button" class="hm-go" data-go>' + btnTxt + '</button>' +
        '<p class="hm-gosub">' + (m.pay
          ? 'پرداخت امن از درگاه موسسه — رسید رسمی پیامک می‌شود'
          : 'ثبت درخواست کمتر از یک دقیقه — کارشناسان ما با شما تماس می‌گیرند') + '</p>' +
      '</div>';

    applyVariant(card);
    // مقداردهی اولیه (پیش از بایند تا استپرها مقدار درست بگیرند)
    m.fields.forEach(function (f) { initField(f); });
    bindForm(card, m);
    refreshTotal(m);
    refreshCond(m);

    $('.hm-x', panel).addEventListener('click', function () { closeModal(); });
    $('[data-go]', panel).addEventListener('click', function () { onSubmit(card, m); });
  }

  function applyVariant(card) {
    var v = VARS[card.v] || VARS.teal;
    panel.setAttribute('data-v', card.v);
    panel.style.setProperty('--hm-c', v.c);
    panel.style.setProperty('--hm-cl', v.cl);
    panel.style.setProperty('--hm-tint', v.tint);
  }

  function initField(f) {
    if (f.t === 'row' || f.t === 'row-3') { f.f.forEach(initField); return; }
    if (f.k) {
      if (f.t === 'chips' || f.t === 'sel' || f.t === 'rads') vals[f.k] = f.def || (f.t === 'rads' ? f.opts[0].v : f.opts[0]);
      if (f.t === 'multi') vals[f.k] = [];
      if (f.t === 'step') vals[f.k] = f.def || f.min || 1;
      if (f.t === 'amt') vals[f.k] = f.presets[1] || f.presets[0];
      if (f.t === 'amt-plain') vals[f.k] = f.def;
    }
  }

  /* ---------- اتصال رویدادها ---------- */
  function bindForm(card, m) {
    // دکمه‌های مبلغ پیش‌فرض (صدقه)
    $$('.hm-amt', panel).forEach(function (btn) {
      btn.addEventListener('click', function () {
        $$('.hm-amt', panel).forEach(function (x) { x.classList.remove('is-on'); });
        btn.classList.add('is-on');
        vals.amount = parseInt(btn.getAttribute('data-amt'), 10);
        var wrap = btn.closest('.hm-f').querySelector('.hm-amt-wrap input');
        if (wrap) wrap.value = '';
        clearErr(btn);
        refreshTotal(m); refreshFoot(m);
      });
    });

    // ورودی‌ها و چیپ‌ها
    $$('[data-k]', panel).forEach(function (inp) {
      var k = inp.getAttribute('data-k');
      if (inp.tagName === 'DIV') { // چیپ‌ها
        var f = findField(m, k);
        var multi = f && f.t === 'multi';
        $$('.hm-chip', inp).forEach(function (ch) {
          ch.addEventListener('click', function () {
            if (multi) {
              var on = ch.getAttribute('aria-pressed') === 'true';
              ch.setAttribute('aria-pressed', on ? 'false' : 'true');
              var v = vals[k] || (vals[k] = []);
              var i = v.indexOf(ch.textContent);
              if (on) { if (i > -1) v.splice(i, 1); } else { v.push(ch.textContent); }
            } else {
              $$('.hm-chip', inp).forEach(function (x) { x.setAttribute('aria-pressed', 'false'); });
              ch.setAttribute('aria-pressed', 'true');
              vals[k] = ch.textContent;
              refreshCond(m); refreshTotal(m);
              // به‌روزرسانی برچسب‌های وابسته به kind (فطریه)
              updateDynLabels(m);
            }
          });
        });
        return;
      }
      if (inp.classList.contains('hm-amt')) {
        inp.addEventListener('click', function () {
          $$('.hm-amt', panel).forEach(function (x) { x.classList.remove('is-on'); });
          inp.classList.add('is-on');
          vals[k] = parseInt(inp.getAttribute('data-amt'), 10);
          var wrap = inp.closest('.hm-f').querySelector('.hm-amt-wrap input');
          if (wrap) wrap.value = '';
          refreshTotal(m); refreshFoot(m);
        });
        return;
      }
      inp.addEventListener('input', function () {
        if (inp.getAttribute('inputmode') === 'numeric') {
          var clean = en(inp.value).replace(/[^\d]/g, '');
          inp.value = clean;
          vals[k] = clean ? parseInt(clean, 10) : '';
          if (k === 'amount') { // مبلغ دلخواه: هایلایت پیش‌فرض‌ها برداشته شود
            $$('.hm-amt', panel).forEach(function (x) { x.classList.remove('is-on'); });
          }
        } else {
          vals[k] = inp.value;
        }
        clearErr(inp);
        refreshTotal(m); refreshFoot(m);
        if (k === 'unit' || k === 'count' || k === 'kind') updateDynLabels(m);
      });
      inp.addEventListener('blur', function () {
        if (inp.getAttribute('inputmode') === 'numeric' && vals[k]) {
          inp.value = money(vals[k]);
        }
      });
      inp.addEventListener('focus', function () {
        if (inp.getAttribute('inputmode') === 'numeric' && vals[k]) {
          inp.value = String(vals[k]);
        }
      });
    });

    // سلکت‌ها
    $$('select[data-k]', panel).forEach(function (sel) {
      vals[sel.getAttribute('data-k')] = sel.value;
      sel.addEventListener('change', function () { vals[sel.getAttribute('data-k')] = sel.value; });
    });

    // استپرها
    $$('.hm-step', panel).forEach(function (st) {
      var holder = st.closest('.hm-f');
      var k = holder ? holder.getAttribute('data-fk') : null;
      var f = findField(m, k);
      var vEl = $('[data-v]', st);
      function setVal(n) {
        n = Math.max(f.min || 1, Math.min(f.max || 99, n));
        vals[k] = n;
        vEl.textContent = fa(n);
        $('[data-dec]', st).disabled = n <= (f.min || 1);
        $('[data-inc]', st).disabled = n >= (f.max || 99);
        refreshTotal(m); refreshFoot(m);
      }
      $('[data-dec]', st).addEventListener('click', function () { setVal((vals[k] || 1) - 1); });
      $('[data-inc]', st).addEventListener('click', function () { setVal((vals[k] || 1) + 1); });
      setVal(vals[k] || f.def || 1);
    });

    // ردیوکارت‌ها
    $$('.hm-rads', panel).forEach(function (rg) {
      var k = rg.getAttribute('data-k');
      $$('.hm-rad', rg).forEach(function (r) {
        function pick() {
          $$('.hm-rad', rg).forEach(function (x) { x.classList.remove('is-on'); x.setAttribute('aria-checked', 'false'); });
          r.classList.add('is-on'); r.setAttribute('aria-checked', 'true');
          vals[k] = r.getAttribute('data-val');
          refreshCond(m);
        }
        r.addEventListener('click', pick);
        r.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
      });
    });
  }

  function findField(m, k) {
    var out = null;
    m.fields.forEach(function (f) {
      if (f.t === 'row' || f.t === 'row-3') { f.f.forEach(function (g) { if (g.k === k) out = g; }); return; }
      if (f.k === k) out = f;
    });
    return out;
  }

  function updateDynLabels(m) {
    m.fields.forEach(function (f) {
      if (f.t === 'row' || f.t === 'row-3') {
        f.f.forEach(function (g) {
          if (g.labelFn) {
            var holder = $('[data-fk="' + g.k + '"]', panel);
            if (holder) { var l = $('[data-lab]', holder); if (l) l.innerHTML = g.labelFn(vals) + (g.req ? ' <span class="hm-req">*</span>' : ''); }
          }
        });
      }
    });
  }

  function refreshTotal(m) {
    var tf = null;
    m.fields.forEach(function (f) { if (f.t === 'total') tf = f; });
    if (!tf) return;
    var el = $('[data-total]', panel);
    if (!el) return;
    var tv = $('[data-tv]', el);
    var t = tf.calc(vals);
    vals.total = t;
    tv.textContent = money(t) + ' تومان';
    refreshFoot(m);
  }

  function refreshFoot(m) {
    if (!m.pay) return;
    var t = vals.total;
    if (t == null) t = parseInt(en(vals.amount), 10) || 0;
    var btn = $('[data-go]', panel);
    if (btn && t >= 10000) {
      btn.innerHTML = 'پرداخت ' + money(t) + ' تومان';
    }
  }

  function refreshCond(m) {
    m.fields.forEach(function (f) {
      var list = (f.t === 'row' || f.t === 'row-3') ? f.f : [f];
      list.forEach(function (g) {
        var holder = $('[data-fk="' + g.k + '"]', panel);
        if (!holder) return;
        if (g.cond) holder.style.display = g.cond(vals) ? '' : 'none';
        if (g.hideIf) holder.style.display = g.hideIf(vals) ? 'none' : '';
      });
    });
  }

  /* ---------- اعتبارسنجی و ثبت ---------- */
  function setErr(k, msg) {
    var holder = $('[data-fk="' + k + '"]', panel);
    if (!holder) return;
    holder.classList.add('hm-err-on');
    var e = $('.hm-err em', holder);
    if (e) e.textContent = msg;
  }
  function clearErr(input) {
    var holder = input && input.closest ? input.closest('.hm-f') : null;
    if (holder) holder.classList.remove('hm-err-on');
  }

  function validate(m) {
    var ok = true, firstBad = null;
    function bad(k, msg) {
      setErr(k, msg); ok = false;
      if (!firstBad) {
        var holder = $('[data-fk="' + k + '"]', panel);
        if (holder) firstBad = holder;
      }
    }
    m.fields.forEach(function (f) {
      var list = (f.t === 'row' || f.t === 'row-3') ? f.f : [f];
      list.forEach(function (g) {
        if (g.cond && !g.cond(vals)) return;
        var v = vals[g.k];
        if (g.t === 'tel') {
          var p = en(v).replace(/\D/g, '');
          if (!p && g.req !== false) bad(g.k, 'شماره موبایل را وارد کنید.');
          else if (p && !/^09\d{9}$/.test(p)) bad(g.k, 'شماره موبایل معتبر نیست (مثال: 09123456789).');
        }
        else if (g.t === 'amt') {
          var n = parseInt(en(v), 10) || 0;
          if (!n) bad(g.k, 'مبلغ را انتخاب یا وارد کنید.');
          else if (n < (g.min || 10000)) bad(g.k, 'حداقل مبلغ ' + money(g.min || 10000) + ' تومان است.');
        }
        else if (g.t === 'multi') {
          if (g.req && (!v || !v.length)) bad(g.k, 'حداقل یک مورد را انتخاب کنید.');
        }
        else if (g.t === 'total') {
          var t = g.calc(vals);
          if (t < (g.min || 10000)) bad(g.k, 'مبلغ قابل پرداخت کمتر از حد مجاز است.');
        }
        else if (g.req && (g.t === 'text' || g.t === 'ta')) {
          if (!v || String(v).trim().length < 2) bad(g.k, 'این مورد را کامل کنید.');
        }
      });
    });
    if (firstBad) {
      var inp = $('input, textarea, select', firstBad);
      if (inp) { try { inp.focus({ preventScroll: false }); } catch (e) {} }
    }
    return ok;
  }

  function summaryText(card, m) {
    var L = ['«' + card.title + '» — موسسه خیریه نور احسان فاطمی'];
    m.fields.forEach(function (f) {
      var list = (f.t === 'row' || f.t === 'row-3') ? f.f : [f];
      list.forEach(function (g) {
        if (g.cond && !g.cond(vals)) return;
        if (g.t === 'total') { L.push('مبلغ: ' + money(g.calc(vals)) + ' تومان'); return; }
        if (g.t === 'amt' || g.t === 'amt-plain') { L.push(g.lab.replace(/\(تومان\)/, '') + ': ' + money(parseInt(en(vals[g.k]), 10) || 0) + ' تومان'); return; }
        if (g.t === 'multi') { L.push((g.lab.split('(')[0] || g.lab).trim() + ': ' + (vals[g.k] || []).join('، ')); return; }
        if (vals[g.k]) L.push((g.lab || g.k) + ': ' + vals[g.k]);
      });
    });
    return L.join('\n');
  }

  function onSubmit(card, m) {
    if (!validate(m)) return;

    var name = (vals.name || '').trim();
    var phone = en(vals.phone).replace(/\D/g, '');

    if (m.pay) {
      var total = vals.total != null ? vals.total : (parseInt(en(vals.amount), 10) || 0);
      payWithGateway({
        card: card,
        title: m.titleFn ? m.titleFn(vals, total) : card.title,
        amount: total,
        name: name, phone: phone,
        purpose: card.id === 'sadaqah'
          ? 'صدقه — ' + (vals.intent || 'عمومی') + (vals.freq && vals.freq !== 'یک‌بار' ? ' (' + vals.freq + ')' : '')
          : (vals.kind || 'فطریه') + (vals.kind === 'نذر و حبس' ? '' : ' (' + fa(vals.count || 0) + (vals.kind === 'کفاره روزه' ? ' روز' : ' نفر') + ')'),
        monthly: card.id === 'sadaqah' && vals.freq !== 'یک‌بار' ? vals.freq : null
      });
      return;
    }

    // فرم‌های غیرمالی: ثبت محلی + نمای موفقیت
    var btn = $('[data-go]', panel);
    btn.disabled = true;
    btn.innerHTML = '<span class="hm-spin"></span>در حال ثبت…';
    setTimeout(function () {
      var code = uid();
      saveRecord({ type: card.id, title: card.title, data: JSON.parse(JSON.stringify(vals)), code: code });
      renderDone(card, m, code);
    }, 750);
  }

  function renderDone(card, m, code) {
    var d = m.done || { title: 'درخواست شما ثبت شد', sub: '', next: [] };
    var summary = summaryText(card, m) + '\nکد پیگیری: ' + code;
    var waHref = 'https://wa.me/' + PHONE_INTL + '?text=' + encodeURIComponent('سلام، ' + summary);

    $('.hm-shell', panel).innerHTML =
      '<div class="hm-mhead">' +
        '<span class="hm-ico">' + svg(card.icon) + '</span>' +
        '<span class="hm-mtitle"><strong>' + esc(d.title) + '</strong><span>' + esc(d.sub) + '</span></span>' +
        '<button type="button" class="hm-x" aria-label="بستن">' + svg('x') + '</button>' +
      '</div>' +
      '<div class="hm-mbody">' +
        '<div class="hm-done">' +
          '<span class="hm-done-ic">' + svg('check') + '</span>' +
          '<div class="hm-code"><small>کد پیگیری</small><b dir="ltr">' + code + '</b><button type="button" data-cpc>کپی</button></div>' +
          '<div class="hm-next"><b>قدم بعدی چیست؟</b>' +
            d.next.map(function (n) { return '<div>' + svg('check') + '<span>' + esc(n) + '</span></div>'; }).join('') +
          '</div>' +
          '<div class="hm-actions">' +
            '<a class="hm-act hm-act-wa" target="_blank" rel="noopener" href="' + waHref + '">' + svg('wa') + 'ارسال خلاصه در واتساپ</a>' +
            '<a class="hm-act hm-act-tel" href="tel:' + PHONE + '">' + svg('tel') + 'تماس با موسسه</a>' +
            '<button type="button" class="hm-act hm-act-gh" data-cp2>کپی مشخصات</button>' +
          '</div>' +
        '</div>' +
      '</div>';
    applyVariant(card);

    $('.hm-x', panel).addEventListener('click', function () { closeModal(); });
    var cp = function () { copyText(summary); };
    $('[data-cpc]', panel).addEventListener('click', cp);
    $('[data-cp2]', panel).addEventListener('click', cp);
  }

  /* ---------- درگاه پرداخت سایت (zestand store پچ‌شده) ---------- */
  function payWithGateway(o) {
    var st = window.__NEC_PAY && window.__NEC_PAY.getState ? window.__NEC_PAY.getState() : null;
    if (!st || typeof st.openPayment !== 'function') {
      toast('درگاه پرداخت هنوز آماده نیست؛ صفحه را یک‌بار تازه‌سازی کنید.');
      return;
    }
    closeModal();
    setTimeout(function () {
      try {
        st.openPayment({
          title: o.title + ' — خیریه نور احسان فاطمی',
          amount: o.amount,
          kind: 'donation',
          payload: {
            name: o.name,
            phone: o.phone,
            amount: o.amount,
            monthly: o.monthly || null,
            purpose: o.purpose
          },
          onSuccess: function (res) {
            saveRecord({
              type: o.card.id, title: o.card.title,
              amount: o.amount, purpose: o.purpose,
              data: { name: o.name, phone: o.phone },
              code: res && res.trackingCode ? res.trackingCode : ''
            });
            toast('پرداخت ثبت شد — کد پیگیری: ' + (res && res.trackingCode ? res.trackingCode : ''));
          }
        });
      } catch (e) {
        toast('خطا در باز کردن درگاه؛ دوباره تلاش کنید.');
      }
    }, 280);
  }

  /* ---------- کپی و Toast ---------- */
  function copyText(t) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(t).then(function () { toast('مشخصات کپی شد.'); }, function () { fallbackCopy(t); });
    } else fallbackCopy(t);
  }
  function fallbackCopy(t) {
    var ta = document.createElement('textarea');
    ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('مشخصات کپی شد.'); } catch (e) { toast('کپی انجام نشد.'); }
    document.body.removeChild(ta);
  }
  function toast(msg) {
    var t = $('.hm-toast');
    if (!t) {
      t = document.createElement('div');
      t.className = 'hm-toast';
      t.setAttribute('role', 'status');
      t.innerHTML = svg('check') + '<span></span>';
      document.body.appendChild(t);
    }
    $('span', t).textContent = msg;
    t.classList.add('show');
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.classList.remove('show'); }, 3400);
  }

  /* ================= شروع ================= */
  function init() {
    if (document.getElementById('help-methods')) return;
    try {
      buildSection();
      ensureNav();
      // پایش حذف احتمالی توسط رندرهای ری‌اکت
      var pending = null;
      var mo = new MutationObserver(function () {
        clearTimeout(pending);
        pending = setTimeout(function () {
          if (!document.getElementById('help-methods')) buildSection();
          ensureNav();
        }, 400);
      });
      mo.observe(document.body, { childList: true, subtree: true });
    } catch (e) {
      if (window.console) console.warn('[help-methods] init error:', e);
    }
  }

  if (document.readyState === 'complete') setTimeout(init, 500);
  else window.addEventListener('load', function () { setTimeout(init, 500); });
})();
