"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";
import { formatJalali } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Row {
  id: string; kind: string; targetType: string; caseId: string | null; campaignId: string | null;
  amountToman: number; note: string | null; createdAt: string;
  donation: { donationNo: string; restriction: string; status: string } | null;
}

const TARGET_FA: Record<string, string> = { case: "پرونده", campaign: "کمپین", program: "برنامه", general_pool: "صندوق عمومی" };

export function AllocationsLedger() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [targetType, setTargetType] = useState("");

  useEffect(() => {
    const params = new URLSearchParams({ page: "1", pageSize: "100" });
    if (targetType) params.set("targetType", targetType);
    fetch(`/api/v1/office/allocations?${params.toString()}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setRows(j?.data ?? []))
      .catch(() => setRows([]));
  }, [targetType]);

  return (
    <Card>
      <CardContent className="p-0">
        <div className="flex flex-wrap gap-2 border-b p-3">
          {["", "case", "campaign", "general_pool"].map((t) => (
            <button
              key={t || "all"}
              onClick={() => setTargetType(t)}
              className={`rounded-full px-3 py-1 text-xs ${targetType === t ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"}`}
            >
              {t === "" ? "همه" : TARGET_FA[t]}
            </button>
          ))}
        </div>
        {rows === null ? (
          <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : rows.length === 0 ? (
          <div className="py-16 text-center text-sm text-muted-foreground">ثبتی وجود ندارد.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr className="border-b bg-muted/50 text-muted-foreground">
                  <th className="p-3 text-start font-medium">کمک</th>
                  <th className="p-3 text-start font-medium">نوع ثبت</th>
                  <th className="p-3 text-start font-medium">مقصد</th>
                  <th className="p-3 text-start font-medium">مبلغ</th>
                  <th className="p-3 text-start font-medium">یادداشت</th>
                  <th className="p-3 text-start font-medium">تاریخ</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-b hover:bg-muted/30">
                    <td className="p-3 ltr-iso font-medium text-primary">
                      {r.donation?.donationNo ?? r.id.slice(0, 8)}
                    </td>
                    <td className="p-3">
                      <Badge variant={r.kind === "reversal" ? "destructive" : "secondary"}>{r.kind === "reversal" ? "برگشت" : "تخصیص"}</Badge>
                    </td>
                    <td className="p-3">{TARGET_FA[r.targetType] ?? r.targetType}</td>
                    <td className={`p-3 ltr-iso font-bold ${r.amountToman < 0 ? "text-destructive" : ""}`}>{formatMoney(r.amountToman)}</td>
                    <td className="p-3 text-xs text-muted-foreground">{r.note ?? "—"}</td>
                    <td className="p-3 text-muted-foreground">{formatJalali(r.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="border-t p-3 text-xs text-muted-foreground">
          مبالغ مثبت = تخصیص، منفی = برگشت. ماندهٔ هر کمک = مجموع همهٔ ثبت‌ها؛ هرگز از مبلغ کمک تجاوز نمی‌کند.
          <Link href="/office/donations" className="ms-1 text-primary hover:underline">ثبت تخصیص جدید از جزئیات کمک</Link>
        </p>
      </CardContent>
    </Card>
  );
}
