/**
 * Jalali (Solar Hijri) conversion + Persian formatting (Stage 1).
 * Gregorian stored in UTC; Jalali presentation only at the view layer (SPEC §8).
 * Algorithm: standard Borkowski/Khayyam table-free implementation.
 */

const FA_DIGITS = ["۰", "۱", "۲", "۳", "۴", "۵", "۶", "۷", "۸", "۹"];

export function toFaDigits(input: string | number): string {
  return String(input).replace(/\d/g, (d) => FA_DIGITS[Number(d)]!);
}

export function normalizeFaDigits(input: string): string {
  return input
    .replace(/[۰-۹]/g, (d) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));
}

function div(a: number, b: number): number {
  return Math.floor(a / b);
}

/** Gregorian -> Jalali [y, m, d]. */
export function toJalali(gy: number, gm: number, gd: number): [number, number, number] {
  const g_d_m = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days =
    355666 + 365 * gy + div(gy2 + 3, 4) - div(gy2 + 99, 100) + div(gy2 + 399, 400) + gd + g_d_m[gm - 1]!;
  let jy = -1595 + 33 * div(days, 12053);
  days %= 12053;
  jy += 4 * div(days, 1461);
  days %= 1461;
  if (days > 365) {
    jy += div(days - 1, 365);
    days = (days - 1) % 365;
  }
  const jm = days < 186 ? 1 + div(days, 31) : 7 + div(days - 186, 30);
  const jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30);
  return [jy, jm, jd];
}

/** Jalali -> Gregorian [y, m, d]. */
export function toGregorian(jy: number, jm: number, jd: number): [number, number, number] {
  const jy2 = jy + 1595;
  let days =
    -355668 + 365 * jy2 + div(jy2, 33) * 8 + div((jy2 % 33) + 3, 4) + jd + (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  let gy = 400 * div(days, 146097);
  days %= 146097;
  if (days > 36524) {
    days -= 1;
    gy += 100 * div(days, 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * div(days, 1461);
  days %= 1461;
  if (days > 365) {
    gy += div(days - 1, 365);
    days = (days - 1) % 365;
  }
  let gd = days + 1;
  const leap = (gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0;
  const sal_a = [0, 31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 1;
  while (gm <= 12 && gd > sal_a[gm]!) {
    gd -= sal_a[gm]!;
    gm++;
  }
  return [gy, gm, gd];
}

const JMONTHS = [
  "فروردین", "اردیبهشت", "خرداد", "تیر", "مرداد", "شهریور",
  "مهر", "آبان", "آذر", "دی", "بهمن", "اسفند",
];

const WEEKDAYS = ["یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه", "شنبه"];

export interface JalaliFormatOptions {
  withTime?: boolean;
  withWeekday?: boolean;
  monthName?: boolean;
}

/** Format a UTC Date as Persian Jalali text (Tehran local time). */
export function formatJalali(date: Date | string | null | undefined, opts: JalaliFormatOptions = {}): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  // Convert to Tehran time (UTC+3:30) manually — no external tz DB.
  const tehran = new Date(d.getTime() + 3.5 * 3600_000);
  const [jy, jm, jd] = toJalali(tehran.getUTCFullYear(), tehran.getUTCMonth() + 1, tehran.getUTCDate());
  const pad = (n: number) => String(n).padStart(2, "0");
  const datePart = opts.monthName
    ? `${toFaDigits(jd)} ${JMONTHS[jm - 1]} ${toFaDigits(jy)}`
    : `${toFaDigits(jy)}/${toFaDigits(pad(jm))}/${toFaDigits(pad(jd))}`;
  const timePart = opts.withTime
    ? ` ساعت ${toFaDigits(pad(tehran.getUTCHours()))}:${toFaDigits(pad(tehran.getUTCMinutes()))}`
    : "";
  const wd = opts.withWeekday ? `${WEEKDAYS[tehran.getUTCDay()]}، ` : "";
  return `${wd}${datePart}${timePart}`;
}

export function jalaliNow(): string {
  return formatJalali(new Date(), { withTime: true, monthName: true });
}
