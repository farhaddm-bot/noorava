"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "@/components/nec/brand";
import { NAV_GROUPS } from "@/components/nec/office/nav-config";
import { cn } from "@/lib/utils";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Menu } from "lucide-react";
import { useState } from "react";

export interface SidebarActor {
  roles: Array<{ code: string }>;
  permissions: string[];
}

/** Renders filtered nav; disabled future items show their stage chip. */
function NavTree({ actor, onNavigate }: { actor: SidebarActor; onNavigate?: () => void }) {
  const pathname = usePathname();
  const perms = new Set(actor.permissions);
  return (
    <nav aria-label="ناوبری پنل سازمانی" className="flex-1 space-y-4 overflow-y-auto px-3 pb-6">
      {NAV_GROUPS.map((group) => {
        const rendered = group.items.map((item) => {
          const allowed = !item.permission || perms.has(item.permission);
          if (!allowed) return null;
          const live = Boolean(item.href);
          const active = item.href ? pathname === item.href || (item.href !== "/office" && pathname.startsWith(item.href + "/")) : false;
          if (live && item.href) {
            return (
              <Link
                key={item.labelFa}
                href={item.href}
                onClick={onNavigate}
                className={cn(
                  "flex items-center justify-between rounded-lg px-3 py-2 text-[13px] transition-colors",
                  active
                    ? "neon-active bg-primary font-bold text-primary-foreground"
                    : "text-sidebar-foreground hover:bg-sidebar-accent",
                )}
              >
                <span>{item.labelFa}</span>
              </Link>
            );
          }
          return (
            <span
              key={item.labelFa}
              aria-disabled
              className="flex cursor-not-allowed items-center justify-between rounded-lg px-3 py-2 text-[13px] text-muted-foreground/70"
              title={`این ماژول در مرحله ${item.stage} نقشه راه فعال می‌شود`}
            >
              <span>{item.labelFa}</span>
              <span className="rounded-full bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground ltr-iso">
                S{item.stage}
              </span>
            </span>
          );
        });
        const visible = rendered.filter(Boolean);
        if (visible.length === 0) return null;
        return (
          <div key={group.key}>
            <p className="mb-1 px-3 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
              {group.labelFa}
            </p>
            <div className="space-y-0.5">{visible}</div>
          </div>
        );
      })}
    </nav>
  );
}

function SidebarBody({ actor, onNavigate }: { actor: SidebarActor; onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col">
      <div className="border-b px-4 py-4">
        <BrandMark href="/office" />
      </div>
      <NavTree actor={actor} onNavigate={onNavigate} />
      <div className="border-t px-4 py-3 text-[11px] leading-relaxed text-muted-foreground">
        پنل سازمانی موسسه خیریه نور احسان فاطمی
        <br />
        <span className="ltr-iso">Noor Ehsan Fatemi CMS · v2.0.0 (glass-neon)</span>
      </div>
    </div>
  );
}

/** Desktop fixed sidebar (RTL start side) — glass-neon edition. */
export function OfficeSidebar({ actor }: { actor: SidebarActor }) {
  return (
    <aside className="glass-side fixed inset-y-0 start-0 z-40 hidden w-64 border-e bg-sidebar lg:block">
      <SidebarBody actor={actor} />
    </aside>
  );
}

/** Mobile off-canvas navigation (trigger rendered by the caller, e.g. topbar). */
export function MobileNavButton({ actor }: { actor: SidebarActor }) {
  const [open, setOpen] = useState(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="باز کردن ناوبری">
          <Menu className="h-5 w-5" />
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="glass-canvas w-72 bg-sidebar p-0">
        <SheetTitle className="sr-only">ناوبری پنل سازمانی</SheetTitle>
        <SidebarBody actor={actor} onNavigate={() => setOpen(false)} />
      </SheetContent>
    </Sheet>
  );
}
