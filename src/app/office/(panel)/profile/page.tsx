import type { Metadata } from "next";
import { requireActorPage } from "@/lib/auth/guards";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatJalali } from "@/lib/jalali";

export const metadata: Metadata = { title: "پروفایل سازمانی" };

export default async function OfficeProfilePage() {
  const actor = await requireActorPage("office", "/office/profile");
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-xl font-extrabold">پروفایل سازمانی</h1>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">اطلاعات کارمند</CardTitle>
          <CardDescription>اطلاعات هویتی از پرونده پرسنلی شما — اصلاحات از طریق منابع انسانی.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <Row label="نام نمایشی" value={actor.displayNameFa} />
          <Row label="ایمیل سازمانی" value={actor.email ?? "—"} ltr />
          <Row label="شماره موبایل" value={actor.phone ?? "—"} ltr />
          <Row label="شماره کارمندی" value={actor.staff?.employeeNo ?? "—"} ltr />
          <Row label="واحد سازمانی" value={actor.staff?.departmentNameFa ?? "—"} />
          <Row label="وضعیت عضویت" value={actor.staff ? (
            <Badge className={actor.staff.status === "active" ? "bg-state-success/10 text-state-success" : "bg-state-warning/10 text-state-warning"}>
              {actor.staff.status === "active" ? "فعال" : actor.staff.status}
            </Badge>
          ) : "بدون عضویت"} />
          <Row label="نقش‌های سازمانی" value={
            <span className="flex flex-wrap gap-1.5">
              {actor.roles.map((r) => (
                <Badge key={r.id} variant="secondary" className="font-normal">{r.nameFa}</Badge>
              ))}
              {actor.roles.length === 0 && "—"}
            </span>
          } />
          <Row label="زمان سرور" value={formatJalali(new Date(), { withTime: true, withWeekday: true, monthName: true })} />
        </CardContent>
      </Card>
    </div>
  );
}

function Row({ label, value, ltr }: { label: string; value: React.ReactNode; ltr?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b pb-3 last:border-0 last:pb-0">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className={`text-left ${ltr ? "ltr-iso" : ""}`}>{value}</span>
    </div>
  );
}
