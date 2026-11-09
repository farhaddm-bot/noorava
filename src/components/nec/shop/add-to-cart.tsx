"use client";

import { useState } from "react";
import { useCart } from "./cart";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ShoppingBasket, Minus, Plus } from "lucide-react";
import { toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

export function AddToCart({ productId, name, price, inStock, stockQty }: { productId: string; name: string; price: number; inStock: boolean; stockQty: number | null }) {
  const add = useCart((s) => s.add);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" onClick={() => setQty((q) => Math.max(1, q - 1))} aria-label="کاهش"><Minus className="h-4 w-4" /></Button>
        <Input className="w-16 text-center" value={toFaDigits(qty)} readOnly />
        <Button variant="outline" size="icon" onClick={() => setQty((q) => Math.min(99, q + 1))} aria-label="افزایش"><Plus className="h-4 w-4" /></Button>
      </div>
      <Button
        className="w-full bg-teal-700 hover:bg-teal-800"
        size="lg"
        disabled={!inStock}
        onClick={() => {
          add({ productId, name, price, quantity: qty, inStock });
          setAdded(true);
          setTimeout(() => setAdded(false), 2000);
        }}
      >
        <ShoppingBasket className="me-2 h-5 w-5" />
        {inStock ? (added ? "به سبد خرید اضافه شد ✓" : "افزودن به سبد خرید") : stockQty !== null ? "ناموجود" : "سفارشی — تماس بگیرید"}
      </Button>
      <p className="text-center text-xs text-muted-foreground">{inStock && stockQty !== null ? `موجودی: ${toFaDigits(stockQty)} عدد` : ""}</p>
    </div>
  );
}
