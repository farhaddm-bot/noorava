import Link from "next/link";
import { BrandMark } from "@/components/nec/brand";
import { requireActorPage } from "@/lib/auth/guards";
import { PublicUserMenu } from "@/components/nec/account/user-menu";

/** Public account shell — brand header, RTL, mobile-friendly. */
export default async function AccountLayout({ children }: { children: React.ReactNode }) {
  const actor = await requireActorPage("public", "/account");
  return (
    <div className="flex min-h-screen flex-col bg-brand-surface">
      <header className="sticky top-0 z-30 border-b bg-card/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4">
          <BrandMark />
          <div className="flex items-center gap-3">
            <nav className="hidden items-center gap-4 text-sm md:flex">
              <Link href="/account" className="text-muted-foreground hover:text-primary">
                نمای کلی
              </Link>
              <Link href="/account/orders" className="text-muted-foreground hover:text-primary">
                سفارش‌های من
              </Link>
              <Link href="/account/beneficiary" className="text-muted-foreground hover:text-primary">
                همراه نور
              </Link>
              <Link href="/account/producer" className="text-muted-foreground hover:text-primary">
                پرتال تولیدگر
              </Link>
              <Link href="/account/profile" className="text-muted-foreground hover:text-primary">
                پروفایل
              </Link>
              <Link href="/account/security" className="text-muted-foreground hover:text-primary">
                امنیت
              </Link>
              <Link href="/account/notifications" className="text-muted-foreground hover:text-primary">
                اعلان‌ها
              </Link>
            </nav>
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
