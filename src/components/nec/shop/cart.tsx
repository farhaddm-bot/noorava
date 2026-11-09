"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export interface CartItem {
  productId: string; variantId?: string; name: string; price: number;
  quantity: number; image?: string; inStock: boolean;
}

interface CartState {
  items: CartItem[];
  add: (item: CartItem) => void;
  setQty: (productId: string, variantId: string | undefined, qty: number) => void;
  remove: (productId: string, variantId?: string) => void;
  clear: () => void;
  total: () => number;
  count: () => number;
}

export const useCart = create<CartState>()(
  persist(
    (set, get) => ({
      items: [],
      add: (item) => set((s) => {
        const key = (i: CartItem) => `${i.productId}:${i.variantId ?? ""}`;
        const existing = s.items.find((i) => key(i) === key(item));
        if (existing) {
          return { items: s.items.map((i) => (key(i) === key(item) ? { ...i, quantity: Math.min(99, i.quantity + item.quantity) } : i)) };
        }
        return { items: [...s.items, item] };
      }),
      setQty: (productId, variantId, qty) => set((s) => ({
        items: s.items.map((i) => (i.productId === productId && (i.variantId ?? undefined) === variantId ? { ...i, quantity: Math.max(1, Math.min(99, qty)) } : i)),
      })),
      remove: (productId, variantId) => set((s) => ({
        items: s.items.filter((i) => !(i.productId === productId && (i.variantId ?? undefined) === variantId)),
      })),
      clear: () => set({ items: [] }),
      total: () => get().items.reduce((s, i) => s + i.price * i.quantity, 0),
      count: () => get().items.reduce((s, i) => s + i.quantity, 0),
    }),
    { name: "nec-shop-cart-v1" },
  ),
);
