import type { Metadata } from "next";
import { requireActorPage } from "@/lib/auth/guards";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatJalali } from "@/lib/jalali";

export const metadata: Metadata = { title: "پروفایل" };

export default async function AccountProfilePage() {
  const actor = await requireActorPage("public", "/account/profile");
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-xl font-extrabold">پروفایل</h1>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">اطلاعات هویتی</CardTitle>
          <CardDescription>
            ایمیل و شماره موبایل به‌عنوان روش‌های تماس/هویت شما استفاده می‌شوند. ویرایش اطلاعات هویتی
            (نام و روش‌های تماس) از طریق پشتیبانی انجام می‌شود تا یکپارچگی سوابق حفظ شود.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <Row label="نام نمایشی" value={actor.displayNameFa} />
          <Row label="ایمیل" value={actor.email ?? "—"} ltr />
          <Row label="شماره موبایل" value={actor.phone ?? "—"} ltr />
          <Row label="نقش‌ها" value={
            <span className="flex flex-wrap gap-1.5">
              {actor.roles.map((r) => (
                <Badge key={r.id} variant="secondary" className="font-normal">
                  {ROLE_FA[r.code] ?? r.nameFa}
                </Badge>
              ))}
              {actor.roles.length === 0 && "—"}
            </span>
          } />
          <Row label="عضویت سازمانی" value={actor.staff ? `کارمند ${actor.staff.employeeNo}${actor.staff.departmentNameFa ? ` — ${actor.staff.departmentNameFa}` : ""}` : "ندارم"} />
          <Row label="ورود دومرحله‌ای" value="از بخش امنیت مدیریت می‌شود" />
          <Row label="عضویت از" value={formatJalali(new Date(), { monthName: true })} />
        </CardContent>
      </Card>
    </div>
  );
}

const ROLE_FA: Record<string, string> = {
  DONOR: "خیر", CUSTOMER: "مشتری", BENEFICIARY: "همراه نور",
  CORPORATE_SPONSOR: "حامی سازمانی", CORPORATE_REPRESENTATIVE: "نماینده حامی",
};

function Row({ label, value, ltr }: { label: string; value: React.ReactNode; ltr?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b pb-3 last:border-0 last:pb-0">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className={`text-left ${ltr ? "ltr-iso" : ""}`}>{value}</span>
    </div>
  );
}
