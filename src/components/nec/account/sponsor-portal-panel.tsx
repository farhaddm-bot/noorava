"use client";

import { useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Loader2, Building2, Download } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Installment { id: string; seq: number; dueOn: string; amountToman: number; status: string; paidAt: string | null }
interface Contract {
  id: string; contractNo: string; titleFa: string; status: string; totalCommittedToman: number; paidToman: number;
  installments: Installment[];
  cases: Array<{ caseNo: string; title: string; status: string } | undefined>;
}
interface Doc { id: string; kind: string; createdAt: string; sizeBytes: number }
interface Rep { id: string; nameFa: string; titleFa: string | null; isPrimary: boolean }
interface Sponsor {
  id: string; sponsorCode: string; nameFa: string; status: string;
  contracts: Contract[]; documents: Doc[]; representatives: Rep[];
}
interface Payload {
  sponsors: Sponsor[];
  donations: Array<{ id: string; donationNo: string; amountToman: number; donatedAt: string; type: string; campaignTitle: string | null; receiptNo: string | null }>;
  totals: { committedToman: number; paidToman: number; donatedToman: number };
}

const KIND_FA: Record<string, string> = { contract: "قرارداد", license: "مجوز", report: "گزارش", receipt: "رسید", other: "سایر" };
const INST_FA: Record<string, string> = { pending: "در انتظار پرداخت", paid: "پرداخت‌شده", overdue: "معوق", cancelled: "لغوشده" };

export function SponsorPortalPanel() {
  const [data, setData] = useState<Payload | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    apiFetch<Payload>("/api/v1/public/me/sponsorship")
      .then(setData)
      .catch((e) => setError(e instanceof ApiClientError ? e.userMessage : "خطا در دریافت اطلاعات"));
  }, []);

  if (error) {
    return <Card><CardContent className="p-8 text-center text-sm text-muted-foreground">{error}</CardContent></Card>;
  }
  if (!data) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <KPI icon={<Building2 className="h-4 w-4 text-primary" />} label="تعهد مالی فعال" value={formatMoney(data.totals.committedToman)} />
        <KPI icon={<Building2 className="h-4 w-4 text-primary" />} label="پرداخت‌شده" value={formatMoney(data.totals.paidToman)} />
        <KPI icon={<Building2 className="h-4 w-4 text-primary" />} label="مجموع کمک سازمانی" value={formatMoney(data.totals.donatedToman)} />
      </div>

      {data.sponsors.map((s) => (
        <div key={s.id} className="space-y-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
                <span>{s.nameFa} <span className="text-sm font-normal text-muted-foreground ltr-iso">({s.sponsorCode})</span></span>
                <Badge variant={s.status === "active" ? "secondary" : "destructive"}>{s.status === "active" ? "فعال" : s.status}</Badge>
              </CardTitle>
            </CardHeader>
            <CardContent className="text-xs text-muted-foreground">
              نمایندگان مجاز: {s.representatives.map((r) => `${r.nameFa}${r.titleFa ? ` (${r.titleFa})` : ""}`).join("، ") || "—"}
            </CardContent>
          </Card>

          {s.contracts.map((ct) => {
            const percent = ct.totalCommittedToman > 0 ? Math.min(100, Math.floor((ct.paidToman / ct.totalCommittedToman) * 100)) : 0;
            return (
              <Card key={ct.id}>
                <CardHeader className="pb-2">
                  <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-sm">
                    <span className="ltr-iso font-bold">{ct.contractNo}</span>
                    <span>{ct.titleFa}</span>
                    <Badge variant={ct.status === "active" ? "secondary" : ct.status === "completed" ? "default" : "outline"}>
                      {ct.status === "active" ? "فعال" : ct.status === "completed" ? "تکمیل‌شده" : ct.status === "draft" ? "پیش‌نویس" : "فسخ‌شده"}
                    </Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3 text-xs">
                  <div>
                    <div className="mb-1 flex justify-between">
                      <span className="ltr-iso">{formatMoney(ct.paidToman)} از {formatMoney(ct.totalCommittedToman)}</span>
                      <span>{toFaDigits(percent)}٪</span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div className="h-full bg-primary" style={{ width: `${percent}%` }} />
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full">
                      <thead>
                        <tr className="text-muted-foreground">
                          <th className="p-2 text-start">قسط</th>
                          <th className="p-2 text-start">سررسید</th>
                          <th className="p-2 text-start">مبلغ</th>
                          <th className="p-2 text-start">وضعیت</th>
                        </tr>
                      </thead>
                      <tbody>
                        {ct.installments.map((i) => (
                          <tr key={i.id} className="border-t">
                            <td className="p-2">{toFaDigits(i.seq)}</td>
                            <td className="p-2">{formatJalali(i.dueOn)}</td>
                            <td className="p-2 ltr-iso">{formatMoney(i.amountToman)}</td>
                            <td className="p-2">
                              <Badge variant={i.status === "paid" ? "secondary" : i.status === "cancelled" ? "destructive" : "outline"}>{INST_FA[i.status] ?? i.status}</Badge>
                              {i.paidAt && <span className="ms-1 text-[10px] text-muted-foreground">{formatJalali(i.paidAt)}</span>}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {ct.cases.filter(Boolean).length > 0 && (
                    <p className="text-muted-foreground">پرونده‌های تحت پشتیبانی: {ct.cases.filter(Boolean).map((c) => c!.title).join("، ")}</p>
                  )}
                </CardContent>
              </Card>
            );
          })}

          {s.documents.length > 0 && (
            <Card>
              <CardHeader className="pb-2"><CardTitle className="text-base">اسناد قابل دریافت</CardTitle></CardHeader>
              <CardContent className="space-y-1.5 text-xs">
                {s.documents.map((d) => (
                  <div key={d.id} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2">
                    <span>{KIND_FA[d.kind] ?? d.kind}</span>
                    <span className="text-muted-foreground">{formatJalali(d.createdAt)}</span>
                    <a href={`/api/v1/public/me/sponsorship/documents/${d.id}`} className="flex items-center gap-1 text-primary hover:underline">
                      <Download className="h-3 w-3" /> دریافت
                    </a>
                  </div>
                ))}
              </CardContent>
            </Card>
          )}
        </div>
      ))}

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-base">تاریخچه پرداخت‌های سازمانی</CardTitle></CardHeader>
        <CardContent className="space-y-1.5 text-xs">
          {data.donations.length === 0 && <p className="text-muted-foreground">پرداختی ثبت نشده است.</p>}
          {data.donations.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2">
              <span className="ltr-iso font-medium">{d.donationNo}</span>
              <span className="ltr-iso">{formatMoney(d.amountToman)}</span>
              <span className="text-muted-foreground">{d.campaignTitle ?? "عمومی"}</span>
              <span className="text-muted-foreground">{formatJalali(d.donatedAt)}</span>
              {d.receiptNo && <span className="ltr-iso text-[10px] text-primary">رسید {d.receiptNo}</span>}
            </div>
          ))}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        این پرتال فقط به سازمان(های) که نمایندهٔ مجاز آن هستید دسترسی دارد. برای افزودن نماینده یا سند جدید با مسئول خیریه تماس بگیرید.
        <Button asChild variant="link" className="h-auto p-0 ps-1 text-xs"><a href="/account">بازگشت به حساب</a></Button>
      </p>
    </div>
  );
}

function KPI({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-center gap-2 text-[11px] text-muted-foreground">{icon}{label}</div>
      <p className="mt-1 font-extrabold ltr-iso">{value}</p>
    </div>
  );
}
