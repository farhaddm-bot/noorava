/**
 * Money helpers (Stage 1) — integer Toman everywhere; display formatting only.
 * Never store formatted strings or floats (DATA_MODEL §1).
 */
import { toFaDigits } from "@/lib/jalali";
import { config } from "@/lib/config";

export function groupDigits(n: number): string {
  const sign = n < 0 ? "-" : "";
  const digits = Math.abs(Math.trunc(n)).toString();
  let out = "";
  for (let i = 0; i < digits.length; i++) {
    if (i > 0 && (digits.length - i) % 3 === 0) out += "٬";
    out += digits[i];
  }
  return sign + out;
}

/** 500000 -> «۵۰۰٬۰۰۰ تومان» (or Rial when configured). */
export function formatMoney(amountToman: number | null | undefined): string {
  if (amountToman == null) return "—";
  const unit = config.app.currency === "RIAL" ? "ریال" : "تومان";
  return `${toFaDigits(groupDigits(amountToman))} ${unit}`;
}
