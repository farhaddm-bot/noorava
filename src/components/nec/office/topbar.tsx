"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { apiFetch, ensureCsrf, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel,
  DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Bell, LogOut, Search, UserRound, ShieldCheck, FileClock, X } from "lucide-react";
import { formatJalali } from "@/lib/jalali";

interface NotificationRow {
  id: string;
  titleFa: string;
  bodyFa: string;
  link: string | null;
  readAt: string | null;
  sentAt: string;
}

interface SearchHit {
  group: string;
  title: string;
  subtitle?: string;
  link: string;
}

/** Office topbar v2.0.0 (glass-neon): breadcrumbs, global search, notification center, user menu. */
export function OfficeTopbar({
  nameFa,
  roleNames,
  breadcrumbs,
  mobileNav,
}: {
  nameFa: string;
  roleNames: string;
  breadcrumbs: Array<{ label: string; href?: string }>;
  mobileNav?: React.ReactNode;
}) {
  const router = useRouter();
  const [unread, setUnread] = useState(0);
  const [notifs, setNotifs] = useState<NotificationRow[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    apiFetch<{ items: NotificationRow[]; unread: number }>("/api/v1/notifications?portal=office")
      .then((data) => {
        if (!cancelled) {
          setNotifs(data.items);
          setUnread(data.unread);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  async function refreshNotifs() {
    const data = await apiFetch<{ items: NotificationRow[]; unread: number }>("/api/v1/notifications?portal=office");
    setNotifs(data.items);
    setUnread(data.unread);
  }

  async function logout() {
    await ensureCsrf();
    await apiFetch("/api/v1/auth/logout?portal=office", { method: "POST" });
    router.push("/office/login");
    router.refresh();
  }

  async function markAllRead() {
    await ensureCsrf();
    await apiFetch("/api/v1/notifications?portal=office", { method: "PATCH", body: { all: true } });
    refreshNotifs().catch(() => undefined);
  }

  return (
    <header className="glass-topbar sticky top-0 z-30 flex h-14 items-center gap-3 border-b px-4">
      {mobileNav}
      {/* Breadcrumbs */}
      <nav aria-label="مسیر صفحه" className="hidden min-w-0 flex-1 items-center gap-1 text-[13px] text-muted-foreground md:flex">
        {breadcrumbs.map((c, i) => (
          <span key={`${c.label}-${i}`} className="flex items-center gap-1">
            {i > 0 && <span className="text-border">/</span>}
            {c.href && i < breadcrumbs.length - 1 ? (
              <Link href={c.href} className="hover:text-primary">{c.label}</Link>
            ) : (
              <span className={i === breadcrumbs.length - 1 ? "font-bold text-foreground" : ""}>{c.label}</span>
            )}
          </span>
        ))}
      </nav>
      <div className="flex flex-1 items-center justify-end gap-2 md:flex-none">
        <GlobalSearch />
        {/* Notification center */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="relative" aria-label="مرکز اعلان‌ها">
              <Bell className="h-5 w-5" />
              {unread > 0 && (
                <span className="absolute -end-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-destructive px-1 text-[10px] font-bold text-white ltr-iso">
                  {unread}
                </span>
              )}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-80">
            <div className="flex items-center justify-between px-2 py-1.5">
              <DropdownMenuLabel className="p-0">اعلان‌ها</DropdownMenuLabel>
              <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={markAllRead}>
                خواندن همه
              </Button>
            </div>
            <DropdownMenuSeparator />
            <div className="max-h-80 overflow-y-auto">
              {notifs === null && (
                <p className="p-4 text-center text-sm text-muted-foreground">
                  <Bell className="mx-auto h-4 w-4 animate-pulse" />
                </p>
              )}
              {notifs?.length === 0 && (
                <p className="p-4 text-center text-sm text-muted-foreground">اعلانی وجود ندارد.</p>
              )}
              {notifs?.slice(0, 8).map((n) => (
                <DropdownMenuItem key={n.id} asChild className="flex-col items-start gap-0.5 py-2.5">
                  <a href={n.link ?? "/office/notifications"}>
                    <span className="w-full text-[13px] font-bold">{n.titleFa}</span>
                    <span className="line-clamp-2 w-full text-xs text-muted-foreground">{n.bodyFa}</span>
                    <span className="w-full text-[10px] text-muted-foreground">{formatJalali(n.sentAt, { withTime: true })}</span>
                  </a>
                </DropdownMenuItem>
              ))}
            </div>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <a href="/office/notifications" className="w-full text-center text-xs text-primary">مشاهده همه اعلان‌ها</a>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {/* User menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="gap-2">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-secondary text-xs font-bold text-primary">
                {nameFa.trim().charAt(0)}
              </span>
              <span className="hidden text-sm md:inline">{nameFa}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel className="text-xs">
              {nameFa}
              <span className="mt-0.5 block font-normal text-muted-foreground">{roleNames}</span>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <a href="/office/profile" className="flex w-full items-center gap-2"><UserRound className="h-4 w-4" /> پروفایل</a>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href="/office/security" className="flex w-full items-center gap-2"><ShieldCheck className="h-4 w-4" /> امنیت و نشست‌ها</a>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={logout} className="text-destructive">
              <LogOut className="h-4 w-4" /> خروج از پنل سازمانی
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}

/** ⌘K-style global search over permitted domains. */
function GlobalSearch() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen(true);
        setTimeout(() => inputRef.current?.focus(), 50);
      }
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    const qTrim = q.trim();
    if (qTrim.length < 2) {
      const t0 = setTimeout(() => setHits(null), 0);
      return () => clearTimeout(t0);
    }
    const t = setTimeout(() => {
      apiFetch<{ hits: SearchHit[] }>(`/api/v1/search?q=${encodeURIComponent(qTrim)}`)
        .then((d) => setHits(d.hits))
        .catch(() => setHits([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q, open]);

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 rounded-xl border bg-muted/40 px-3 py-1.5 text-xs text-muted-foreground transition-colors hover:bg-muted"
      >
        <Search className="h-4 w-4" />
        <span className="hidden sm:inline">جستجوی سراسری</span>
        <kbd className="ltr-iso hidden rounded border bg-card px-1.5 text-[10px] sm:inline">Ctrl K</kbd>
      </button>
    );
  }

  const grouped = new Map<string, SearchHit[]>();
  hits?.forEach((h) => {
    const arr = grouped.get(h.group) ?? [];
    arr.push(h);
    grouped.set(h.group, arr);
  });

  return (
    <div ref={boxRef} className="fixed inset-0 z-50 flex items-start justify-center bg-black/30 p-4 pt-24" onClick={() => setOpen(false)}>
      <div className="w-full max-w-lg overflow-hidden rounded-2xl border bg-card shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="h-4 w-4 text-muted-foreground" />
          <Input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="جستجو در کاربران، سجل حسابرسی، سازمان…"
            className="h-12 border-0 shadow-none focus-visible:ring-0"
          />
          <Button variant="ghost" size="icon" onClick={() => setOpen(false)} aria-label="بستن جستجو">
            <X className="h-4 w-4" />
          </Button>
        </div>
        <div className="max-h-80 overflow-y-auto p-2">
          {q.trim().length < 2 && (
            <p className="p-4 text-center text-xs text-muted-foreground">
              حداقل ۲ نویسه وارد کنید — نتایج فقط در حوزه‌های مجاز شماست.
            </p>
          )}
          {hits !== null && hits.length === 0 && q.trim().length >= 2 && (
            <p className="p-4 text-center text-xs text-muted-foreground">نتیجه‌ای یافت نشد.</p>
          )}
          {[...grouped.entries()].map(([group, items]) => (
            <div key={group} className="mb-2">
              <p className="px-2 py-1 text-[11px] font-bold text-muted-foreground">{group}</p>
              {items.map((h, i) => (
                <button
                  key={`${h.link}-${i}`}
                  className="block w-full rounded-lg px-3 py-2 text-start text-sm hover:bg-muted"
                  onClick={() => {
                    setOpen(false);
                    router.push(h.link);
                  }}
                >
                  <span className="font-medium">{h.title}</span>
                  {h.subtitle && <span className="ms-2 text-xs text-muted-foreground">{h.subtitle}</span>}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
