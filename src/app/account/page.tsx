import type { Metadata } from "next";
import Link from "next/link";
import { requireActorPage } from "@/lib/auth/guards";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatJalali } from "@/lib/jalali";
import { unreadCount } from "@/modules/identity/notifications.service";
import { Bell, ShieldCheck, UserRound, HeartHandshake, RefreshCcw, Building2 } from "lucide-react";

export const metadata: Metadata = { title: "نمای کلی حساب" };

const ROLE_LABELS: Record<string, string> = {
  DONOR: "خیر",
  CUSTOMER: "مشتری",
  BENEFICIARY: "همراه نور",
  CORPORATE_SPONSOR: "حامی سازمانی",
  CORPORATE_REPRESENTATIVE: "نماینده حامی سازمانی",
  SUPER_ADMIN: "مدیر ارشد سیستم",
  CEO: "مدیرعامل",
};

export default async function AccountPage() {
  const actor = await requireActorPage("public", "/account");
  const unread = await unreadCount(actor.userId);

  const codes = actor.roles.map((r) => r.code);
  const has = (...needles: string[]) => codes.some((c) => needles.includes(c));
  const isPrivileged = has("SUPER_ADMIN", "CEO");
  const tiles = [
    {
      href: "/account/donations",
      title: "کمک‌های من",
      desc: "تاریخچه کمک، رسیدها و پرونده‌های حمایتی‌شده",
      icon: HeartHandshake,
      show: true,
    },
    {
      href: "/account/recurring",
      title: "کمک مستمر",
      desc: "طرح‌های ماهانه، توقف/ادامه و تاریخچه شارژ",
      icon: RefreshCcw,
      show: has("DONOR", "CORPORATE_SPONSOR", "CORPORATE_REPRESENTATIVE") || isPrivileged,
    },
    {
      href: "/account/sponsorship",
      title: "پرتال حامی سازمانی",
      desc: "قراردادها، اقساط، اسناد و گزارش سازمان حامی",
      icon: Building2,
      show: has("CORPORATE_SPONSOR", "CORPORATE_REPRESENTATIVE") || isPrivileged,
    },
    {
      href: "/account/beneficiary",
      title: "همراه نور",
      desc: "وضعیت پرونده، پیگیری‌ها و اطلاعات پشتیبان",
      icon: HeartHandshake,
      show: has("BENEFICIARY") || isPrivileged,
    },
    {
      href: "/account/producer",
      title: "پرتال تولیدگر",
      desc: "سفارش‌های تولید، محصولات و تسویه‌ها",
      icon: Building2,
      show: has("PRODUCER") || isPrivileged,
    },
    {
      href: "/account/profile",
      title: "پروفایل",
      desc: "مشاهده و ویرایش اطلاعات هویتی",
      icon: UserRound,
      show: true,
    },
    {
      href: "/account/security",
      title: "امنیت",
      desc: "رمز عبور، نشست‌ها، ورود دومرحله‌ای و سجل ورود",
      icon: ShieldCheck,
    },
    {
      href: "/account/notifications",
      title: "اعلان‌ها",
      desc: unread > 0 ? `${unread} اعلان خوانده‌نشده` : "همه اعلان‌ها خوانده شده‌اند",
      icon: Bell,
    },
  ];

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">سلام {actor.displayNameFa} 👋</CardTitle>
          <CardDescription>
            این نمای کلی حساب شماست. نقش‌های فعال شما در این پرتال:
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-2">
          {actor.roles.length === 0 && (
            <Badge variant="outline">بدون نقش فعال — با پشتیبانی تماس بگیرید</Badge>
          )}
          {actor.roles.map((r) => (
            <Badge key={r.id} className="bg-secondary text-secondary-foreground hover:bg-secondary">
              {ROLE_LABELS[r.code] ?? r.nameFa}
            </Badge>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.filter((t) => t.show).map((t) => (
          <Link key={t.href} href={t.href} className="group rounded-2xl border bg-card p-5 shadow-sm transition-shadow hover:shadow-md">
            <t.icon className="h-6 w-6 text-primary" />
            <h3 className="mt-3 font-bold group-hover:text-primary">{t.title}</h3>
            <p className="mt-1 text-sm text-muted-foreground">{t.desc}</p>
          </Link>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">آخرین ورود</CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          {formatJalali(new Date(), { withTime: true, withWeekday: true, monthName: true })}
          <div className="mt-3 rounded-xl bg-muted/60 p-3 text-xs leading-relaxed">
            <HeartHandshake className="mb-1 h-4 w-4 text-brand-accent" />
            برای کمک آنلاین به صفحهٔ <a href="/donate" className="text-primary hover:underline">کمک مالی</a> و برای خرید از فروشگاه دست‌ساز به <a href="/shop" className="text-primary hover:underline">فروشگاه</a> یا <a href="/account/orders" className="text-primary hover:underline">«سفارش‌های من»</a> مراجعه کنید.
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
