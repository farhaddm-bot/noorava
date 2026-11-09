"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/nec/shared/status-badge";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Totals { lifetimeToman: number; thisYearToman: number; donationCount: number; firstDonationAt: string | null; lastDonationAt: string | null; favoriteChannel: string | null; activeRecurringCount: number }
interface Donation { id: string; donationNo: string; type: string; status: string; isMonetary: boolean; amountToman: number; inKindValueToman: number | null; channel: string; isAnonymous: boolean; donatedAt: string; campaign: { titleFa: string } | null; caseLabel: { caseNo: string; title: string } | null; receipt: { receiptNo: string } | null }
interface Plan { id: string; planNo: string; amountToman: number; frequency: string; status: string; nextChargeAt: string | null }
interface Segment { id: string; nameFa: string }
interface Detail {
  id: string; donorCode: string; status: string; isAnonymousPublic: boolean; givingNotes: string | null;
  person: { id: string; firstName: string; lastName: string; phone: string | null; email: string | null; address: string | null; preferredChannel: string | null };
  totals: Totals; donations: Donation[]; recurringPlans: Plan[];
  segmentMemberships: Array<{ segment: Segment }>; interactions: Array<{ id: string; kind: string; summary: string; occurredAt: string }>;
  receipts: Array<{ receiptNo: string; amountToman: number; issuedAt: string }>;
}

const KIND_FA: Record<string, string> = { note: "یادداشت", call: "تماس", sms: "پیامک", email: "ایمیل", visit: "بازدید", meeting: "جلسه" };

export function DonorDetailPanel({ donorId, perms }: { donorId: string; perms: { update: boolean; manageSegments: boolean } }) {
  const [d, setD] = useState<Detail | null>(null);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [interaction, setInteraction] = useState({ kind: "call", summary: "" });
  const [addSegmentId, setAddSegmentId] = useState("");

  const load = useCallback(() => {
    apiFetch<Detail>(`/api/v1/office/donors/${donorId}`).then(setD).catch(() => setD(null));
    apiFetch<Segment[]>("/api/v1/office/donor-segments").then(setSegments).catch(() => undefined);
  }, [donorId]);
  useEffect(load, [load]);

  if (!d) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  const run = async (key: string, fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(key); setMsg("");
    try { await fn(); setMsg(okMsg); load(); } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); } finally { setBusy(""); }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
            <span>{d.person.firstName} {d.person.lastName} <span className="text-sm font-normal text-muted-foreground ltr-iso">({d.donorCode})</span></span>
            <span className="flex items-center gap-2">
              {d.isAnonymousPublic && <Badge variant="outline">ناشناس در انتساب عمومی</Badge>}
              {perms.update && (
                <Switch checked={d.isAnonymousPublic} onCheckedChange={(v) => run("anon", () => apiFetch(`/api/v1/office/donors/${d.id}`, { method: "PATCH", body: { isAnonymousPublic: v } }), "به‌روزرسانی شد")} id="anon" />
              )}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <F label="مجموع کمک (کل)" value={formatMoney(d.totals.lifetimeToman)} />
          <F label="کمک امسال" value={formatMoney(d.totals.thisYearToman)} />
          <F label="تعداد پرداخت" value={toFaDigits(d.totals.donationCount)} />
          <F label="آخرین کمک" value={d.totals.lastDonationAt ? formatJalali(d.totals.lastDonationAt) : "—"} />
          <F label="کانال محبوب" value={d.totals.favoriteChannel ?? "—"} />
          <F label="طرح‌های مستمر فعال" value={toFaDigits(d.totals.activeRecurringCount)} />
          <F label="موبایل" value={d.person.phone ?? "—"} />
          <F label="ایمیل" value={d.person.email ?? "—"} />
        </CardContent>
      </Card>

      {msg && <p className="rounded-lg bg-muted px-3 py-2 text-sm">{msg}</p>}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2"><CardTitle className="text-base">تاریخچه کمک‌ها</CardTitle></CardHeader>
          <CardContent className="max-h-96 space-y-1.5 overflow-y-auto text-xs">
            {d.donations.length === 0 && <p className="text-muted-foreground">کمکی ثبت نشده است.</p>}
            {d.donations.map((don) => (
              <Link key={don.id} href={`/office/donations/${don.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2 hover:bg-muted/60">
                <span className="ltr-iso font-medium">{don.donationNo}</span>
                <StatusBadge family="donation" value={don.status} />
                <span className="ltr-iso">{don.isMonetary ? formatMoney(don.amountToman) : "کالا"}</span>
                <span>{don.campaign?.titleFa ?? don.caseLabel?.title ?? "عمومی"}</span>
                <span className="text-muted-foreground">{formatJalali(don.donatedAt)}</span>
              </Link>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">بخش‌های خیر</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-xs">
            {d.segmentMemberships.length === 0 && <p className="text-muted-foreground">عضو بخشی نیست.</p>}
            {d.segmentMemberships.map((m) => (
              <div key={m.segment.id} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2">
                <span>{m.segment.nameFa}</span>
                {perms.manageSegments && (
                  <Button size="sm" variant="ghost" disabled={busy === "seg"} onClick={() => run("seg", () => apiFetch(`/api/v1/office/donors/${d.id}/segments?donorProfileId=${d.id}`, { method: "DELETE" }), "حذف شد")}>
                    <Trash2 className="h-3 w-3" />
                  </Button>
                )}
              </div>
            ))}
            {perms.manageSegments && (
              <div className="flex gap-2 pt-2">
                <Select value={addSegmentId} onValueChange={setAddSegmentId}>
                  <SelectTrigger className="flex-1"><SelectValue placeholder="افزودن به بخش…" /></SelectTrigger>
                  <SelectContent>
                    {segments.filter((s) => !d.segmentMemberships.some((m) => m.segment.id === s.id)).map((s) => (
                      <SelectItem key={s.id} value={s.id}>{s.nameFa}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button size="sm" disabled={!addSegmentId || busy === "seg"} onClick={() => run("seg", () => apiFetch(`/api/v1/office/donors/${addSegmentId}/segments`, { method: "POST", body: { donorProfileId: d.id } }), "افزوده شد")}><Plus className="h-3 w-3" /></Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="pb-2"><CardTitle className="text-base">تعاملات و تماس‌ها</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-xs">
            {d.interactions.length === 0 && <p className="text-muted-foreground">تعاملی ثبت نشده است.</p>}
            {d.interactions.map((i) => (
              <div key={i.id} className="rounded-lg bg-muted/40 px-3 py-2">
                <span className="font-medium">{KIND_FA[i.kind] ?? i.kind}</span>
                <span className="ms-2 text-muted-foreground">{formatJalali(i.occurredAt, { withTime: true })}</span>
                <p className="mt-1">{i.summary}</p>
              </div>
            ))}
            {perms.update && (
              <div className="mt-3 grid gap-2 rounded-lg border p-3">
                <div className="grid grid-cols-3 gap-2">
                  <Select value={interaction.kind} onValueChange={(v) => setInteraction({ ...interaction, kind: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>{Object.entries(KIND_FA).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}</SelectContent>
                  </Select>
                  <Input className="col-span-2" placeholder="خلاصه تماس/یادداشت…" value={interaction.summary} onChange={(e) => setInteraction({ ...interaction, summary: e.target.value })} />
                </div>
                <Button size="sm" variant="outline" disabled={!interaction.summary.trim() || busy === "int"} onClick={() => run("int", () => apiFetch(`/api/v1/office/donors/${d.id}/interactions`, { method: "POST", body: interaction }), "ثبت شد")}>ثبت تعامل</Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">طرح‌های مستمر و رسیدها</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-xs">
            {d.recurringPlans.map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2">
                <span className="ltr-iso">{p.planNo}</span>
                <span className="ltr-iso">{formatMoney(p.amountToman)}</span>
                <span>{p.frequency}</span>
                <StatusBadge family="case" value={p.status === "active" ? "approved" : "suspended"} />
              </div>
            ))}
            <div className="pt-2 text-[11px] text-muted-foreground">رسیدها: {d.receipts.slice(0, 5).map((r) => r.receiptNo).join("، ") || "—"}</div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function F({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-muted/40 px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="font-medium">{value}</p>
    </div>
  );
}
