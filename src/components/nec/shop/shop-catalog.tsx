"use client";

import Link from "next/link";
import { useCart } from "./cart";
import { ShoppingBasket } from "lucide-react";
import { formatMoney } from "@/lib/money";
import { toFaDigits } from "@/lib/jalali";

/** Floating cart bar shown on shop pages (client cart persisted locally). */
export function ShopCartBar() {
  const items = useCart((s) => s.items);
  const count = items.reduce((s, i) => s + i.quantity, 0);
  const total = items.reduce((s, i) => s + i.price * i.quantity, 0);
  if (count === 0) return null;
  return (
    <Link
      href="/shop/checkout"
      className="fixed bottom-4 start-1/2 z-40 flex w-[92%] max-w-md -translate-x-1/2 items-center justify-between rounded-2xl bg-teal-800 px-5 py-3 text-white shadow-xl rtl:translate-x-1/2"
    >
      <span className="flex items-center gap-2 text-sm font-bold">
        <ShoppingBasket className="h-5 w-5" />
        سبد خرید ({toFaDigits(count)} قلم)
      </span>
      <span className="text-sm font-extrabold">{formatMoney(total)}</span>
    </Link>
  );
}
