import Link from "next/link";
import { BrandMark } from "@/components/nec/brand";
import { requireActorPage } from "@/lib/auth/guards";
import { PublicUserMenu } from "@/components/nec/account/user-menu";
import { AccountMobileNav } from "@/components/nec/account/mobile-nav";

/** Public account shell — brand header, RTL, mobile-friendly. */
export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActorPage("public", "/account");
  const codes = actor.roles.map((r) => r.code);
  const has = (...needles: string[]) => codes.some((c) => needles.includes(c));
  const isPrivileged = has("SUPER_ADMIN", "CEO");
  const links = [
    { href: "/account", label: "نمای کلی", show: true },
    { href: "/account/orders", label: "سفارش‌های من", show: true },
    { href: "/account/recurring", label: "کمک مستمر", show: has("DONOR", "CORPORATE_SPONSOR", "CORPORATE_REPRESENTATIVE") || isPrivileged },
    { href: "/account/sponsorship", label: "حامی سازمانی", show: has("CORPORATE_SPONSOR", "CORPORATE_REPRESENTATIVE") || isPrivileged },
    { href: "/account/beneficiary", label: "همراه نور", show: has("BENEFICIARY") || isPrivileged },
    { href: "/account/producer", label: "پرتال تولیدگر", show: has("PRODUCER") || isPrivileged },
    { href: "/account/profile", label: "پروفایل", show: true },
    { href: "/account/security", label: "امنیت", show: true },
    { href: "/account/notifications", label: "اعلان‌ها", show: true },
  ].filter((l) => l.show);
  return (
    <div className="flex min-h-screen flex-col bg-brand-surface">
      <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4">
          <BrandMark />
          <div className="flex items-center gap-3">
            <nav className="hidden items-center gap-4 text-sm md:flex" aria-label="ناوبری حساب">
              {links.map((l) => (
                <Link key={l.href} href={l.href} className="text-muted-foreground hover:text-primary">
                  {l.label}
                </Link>
              ))}
            </nav>
            <AccountMobileNav actor={{ roles: actor.roles.map((r) => ({ code: r.code })) }} />
            <PublicUserMenu nameFa={actor.displayNameFa} />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6">{children}</main>
      <footer className="border-t bg-card py-4 text-center text-xs text-muted-foreground">
        موسسه خیریه نور احسان فاطمی — پرتال عمومی
      </footer>
    </div>
  );
}
