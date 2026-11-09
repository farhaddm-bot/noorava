"use client";

// S7-UX 7.1: the /account portal previously had NO mobile navigation — on
// phones users could not reach orders/security/notifications at all. A Sheet
// menu (same pattern as the office sidebar) mirrors the desktop nav, filtered
// by the actor's roles so irrelevant portals never appear.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Menu } from "lucide-react";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export interface AccountNavActor {
  roles: Array<{ code: string }>;
}

const has = (roles: Array<{ code: string }>, ...codes: string[]) =>
  roles.some((r) => codes.includes(r.code));

export function accountLinks(actor: AccountNavActor): Array<{ href: string; label: string }> {
  const links = [
    { href: "/account", label: "نمای کلی", show: true },
    { href: "/account/orders", label: "سفارش‌های من", show: true },
    { href: "/account/donations", label: "کمک‌های من", show: true },
    { href: "/account/recurring", label: "کمک مستمر", show: has(actor.roles, "DONOR", "CORPORATE_SPONSOR", "CORPORATE_REPRESENTATIVE", "SUPER_ADMIN", "CEO") },
    { href: "/account/sponsorship", label: "پرتال حامی سازمانی", show: has(actor.roles, "CORPORATE_SPONSOR", "CORPORATE_REPRESENTATIVE", "SUPER_ADMIN", "CEO") },
    { href: "/account/beneficiary", label: "همراه نور", show: has(actor.roles, "BENEFICIARY", "SUPER_ADMIN", "CEO") },
    { href: "/account/producer", label: "پرتال تولیدگر", show: has(actor.roles, "PRODUCER", "SUPER_ADMIN", "CEO") },
    { href: "/account/profile", label: "پروفایل", show: true },
    { href: "/account/security", label: "امنیت", show: true },
    { href: "/account/notifications", label: "اعلان‌ها", show: true },
  ];
  return links.filter((l) => l.show);
}

export function AccountMobileNav({ actor }: { actor: AccountNavActor }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const links = accountLinks(actor);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" size="icon" className="md:hidden" aria-label="باز کردن منوی حساب">
          <Menu className="h-5 w-5" />
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-72 overflow-y-auto p-4" dir="rtl">
        <SheetTitle className="mb-3 text-sm text-muted-foreground">منوی حساب</SheetTitle>
        <nav aria-label="ناوبری حساب" className="space-y-1">
          {links.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              onClick={() => setOpen(false)}
              className={cn(
                "block rounded-lg px-3 py-2 text-sm",
                pathname === l.href ? "bg-secondary font-semibold text-secondary-foreground" : "text-muted-foreground hover:bg-muted",
              )}
            >
              {l.label}
            </Link>
          ))}
        </nav>
      </SheetContent>
    </Sheet>
  );
}
