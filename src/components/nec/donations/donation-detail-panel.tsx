"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/nec/shared/status-badge";
import { Loader2 } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Tx { id: string; gateway: string; authority: string; status: string; referenceNo: string | null; failureReason: string | null; amountToman: number; initiatedAt: string; completedAt: string | null }
interface Alloc { id: string; kind: string; targetType: string; caseId: string | null; campaignId: string | null; amountToman: number; note: string | null; createdAt: string }
interface Refund { id: string; amountToman: number; reason: string; status: string; proposedAt: string; rejectedReason: string | null; gatewayReference: string | null }
interface Receipt { receiptNo: string; amountToman: number; donorLabelFa: string; issuedAt: string }
interface Detail {
  id: string; donationNo: string; type: string; restriction: string; status: string;
  isMonetary: boolean; amountToman: number; inKindDescription: string | null; inKindValueToman: number | null;
  channel: string; isAnonymous: boolean; donatedAt: string; verifiedAt: string | null; refundedToman: number;
  donorProfile: { id: string; person: { firstName: string; lastName: string; phone: string | null } } | null;
  campaign: { campaignNo: string; titleFa: string } | null;
  transactions: Tx[]; allocations: Alloc[]; refunds: Refund[]; receipt: Receipt | null;
}

const TARGET_FA: Record<string, string> = { case: "پرونده", campaign: "کمپین", program: "برنامه", general_pool: "صندوق عمومی" };
const REFUND_FA: Record<string, string> = { proposed: "پیشنهادشده", approved: "تأییدشده", rejected: "ردشده", processed: "پردازش‌شده" };

export function DonationDetailPanel({ donationId, perms }: { donationId: string; perms: { allocate: boolean; refundPropose: boolean; refundApprove: boolean; reconcile: boolean; receiptIssue: boolean } }) {
  const [d, setD] = useState<Detail | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [alloc, setAlloc] = useState({ targetType: "general_pool", targetId: "", amountToman: "", note: "" });
  const [refund, setRefund] = useState({ amountToman: "", reason: "" });

  const load = useCallback(() => {
    apiFetch<Detail>(`/api/v1/office/donations/${donationId}`).then(setD).catch(() => setD(null));
  }, [donationId]);
  useEffect(load, [load]);

  if (!d) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  const balance = d.allocations.reduce((a, x) => a + x.amountToman, 0);
  const available = d.amountToman - d.refundedToman - balance;

  const run = async (key: string, fn: () => Promise<unknown>, okMsg: string) => {
    setBusy(key); setMsg("");
    try { await fn(); setMsg(okMsg); load(); } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا در انجام عملیات"); } finally { setBusy(""); }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
            <span className="ltr-iso">{d.donationNo}</span>
            <span className="flex items-center gap-2">
              <StatusBadge family="donation" value={d.status} />
              {d.isAnonymous && <Badge variant="outline">ناشناس</Badge>}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <Info label="خیر" value={d.isAnonymous ? "ناشناس" : d.donorProfile ? `${d.donorProfile.person.firstName} ${d.donorProfile.person.lastName}` : "—"} href={d.donorProfile ? `/office/donors/${d.donorProfile.id}` : undefined} />
          <Info label="مبلغ" value={d.isMonetary ? formatMoney(d.amountToman) : `کالا — ${d.inKindDescription ?? ""} (${d.inKindValueToman ? formatMoney(d.inKindValueToman) : "—"})`} />
          <Info label="نوع / مقید" value={{ general: "عمومی", case: "پرونده", campaign: "کمپین", recurring: "مستمر", corporate: "سازمانی", in_kind: "غیرنقدی" }[d.type] ?? d.type + " · " + ({ unrestricted: "آزاد", case: "پرونده", campaign: "کمپین", program: "برنامه" }[d.restriction] ?? d.restriction)} />
          <Info label="تاریخ" value={formatJalali(d.donatedAt, { withTime: true })} />
          {d.campaign && <Info label="کمپین" value={`${d.campaign.titleFa} (${d.campaign.campaignNo})`} />}
          <Info label="مانده قابل تخصیص" value={formatMoney(Math.max(0, available))} strong />
          <Info label="بازگشت‌یافته" value={d.refundedToman > 0 ? formatMoney(d.refundedToman) : "—"} />
          <Info label="رسید" value={d.receipt?.receiptNo ?? "صادر نشده"} />
        </CardContent>
      </Card>

      {msg && <p className="rounded-lg bg-muted px-3 py-2 text-sm">{msg}</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">تراکنش‌های درگاه</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-xs">
            {d.transactions.length === 0 && <p className="text-muted-foreground">تراکنش درگاهی ندارد (ثبت دفتری).</p>}
            {d.transactions.map((t) => (
              <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2">
                <span className="font-medium">{t.gateway}</span>
                <StatusBadge family="donation" value={t.status === "success" ? "verified" : t.status === "failed" ? "failed" : "pending"} />
                <span className="ltr-iso">{t.referenceNo ?? t.authority.slice(0, 14) + "…"}</span>
                <span>{formatMoney(t.amountToman)}</span>
                <span className="text-muted-foreground">{formatJalali(t.initiatedAt)}</span>
                {t.failureReason && <span className="text-destructive">{t.failureReason}</span>}
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">تخصیص‌ها (دفتر تأمین مالی)</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-xs">
            {d.allocations.length === 0 && <p className="text-muted-foreground">تخصیصی ثبت نشده — مبلغ آزاد است.</p>}
            {d.allocations.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2">
                <Badge variant={a.kind === "reversal" ? "destructive" : "secondary"}>{a.kind === "reversal" ? "برگشت" : "تخصیص"}</Badge>
                <span>{TARGET_FA[a.targetType] ?? a.targetType}</span>
                <span className={`ltr-iso font-bold ${a.amountToman < 0 ? "text-destructive" : ""}`}>{formatMoney(a.amountToman)}</span>
                <span className="text-muted-foreground">{a.note ?? ""} · {formatJalali(a.createdAt)}</span>
                {a.kind === "allocation" && perms.allocate && (
                  <Button size="sm" variant="outline" disabled={busy === `rev-${a.id}`} onClick={() => {
                    const reason = prompt("دلیل برگشت تخصیص:");
                    if (!reason) return;
                    run(`rev-${a.id}`, () => apiFetch(`/api/v1/office/allocations/${a.id}/reverse`, { method: "POST", body: { reason } }), "برگشت ثبت شد");
                  }}>برگشت</Button>
                )}
              </div>
            ))}
            {perms.allocate && d.isMonetary && d.status === "verified" && (
              <div className="mt-3 grid gap-2 rounded-lg border p-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <Label>مقصد</Label>
                    <Select value={alloc.targetType} onValueChange={(v) => setAlloc({ ...alloc, targetType: v, targetId: d.restriction === "case" && v === "case" ? (d as unknown as { caseId?: string }).caseId ?? "" : d.restriction === "campaign" && v === "campaign" ? (d as unknown as { campaignId?: string }).campaignId ?? "" : "" })}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {d.restriction === "case" && <SelectItem value="case">پرونده (مقید)</SelectItem>}
                        {d.restriction === "campaign" && <SelectItem value="campaign">کمپین (مقید)</SelectItem>}
                        {d.restriction === "unrestricted" && <><SelectItem value="general_pool">صندوق عمومی</SelectItem><SelectItem value="campaign">کمپین</SelectItem><SelectItem value="case">پرونده</SelectItem></>}
                      </SelectContent>
                    </Select>
                  </div>
                  <div><Label>مبلغ (تومان)</Label><Input value={alloc.amountToman} onChange={(e) => setAlloc({ ...alloc, amountToman: e.target.value })} inputMode="numeric" /></div>
                </div>
                {alloc.targetType !== "general_pool" && !((d.restriction === "case" && alloc.targetType === "case") || (d.restriction === "campaign" && alloc.targetType === "campaign")) && (
                  <div><Label>شناسهٔ {alloc.targetType === "case" ? "پرونده" : "کمپین"} مقصد</Label><Input value={alloc.targetId} onChange={(e) => setAlloc({ ...alloc, targetId: e.target.value })} placeholder="شناسهٔ مقصد (از صفحهٔ پرونده/کمپین)" dir="ltr" /></div>
                )}
                <div><Label>یادداشت</Label><Input value={alloc.note} onChange={(e) => setAlloc({ ...alloc, note: e.target.value })} /></div>
                <Button size="sm" disabled={busy === "alloc"} onClick={() =>
                  run("alloc", () => apiFetch("/api/v1/office/allocations", {
                    method: "POST",
                    body: {
                      donationId: d.id,
                      targetType: alloc.targetType,
                      amountToman: alloc.amountToman,
                      ...(alloc.targetType === "case" && alloc.targetId ? { caseId: alloc.targetId } : {}),
                      ...(alloc.targetType === "campaign" && alloc.targetId ? { campaignId: alloc.targetId } : {}),
                      note: alloc.note || undefined,
                    },
                  }), "تخصیص ثبت شد")
                }>{busy === "alloc" && <Loader2 className="me-2 h-4 w-4 animate-spin" />} ثبت تخصیص</Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">بازگشت وجه</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-xs">
            {d.refunds.length === 0 && <p className="text-muted-foreground">درخواستی ثبت نشده.</p>}
            {d.refunds.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2">
                <Badge variant={r.status === "processed" ? "secondary" : r.status === "rejected" ? "destructive" : "outline"}>{REFUND_FA[r.status] ?? r.status}</Badge>
                <span className="ltr-iso font-bold">{formatMoney(r.amountToman)}</span>
                <span className="text-muted-foreground">{r.reason}</span>
                {r.gatewayReference && <span className="ltr-iso">{r.gatewayReference}</span>}
                {r.rejectedReason && <span className="text-destructive">{r.rejectedReason}</span>}
                {r.status === "proposed" && perms.refundApprove && (
                  <span className="flex gap-1">
                    <Button size="sm" variant="outline" disabled={busy === `ref-a-${r.id}`} onClick={() => run(`ref-a-${r.id}`, () => apiFetch(`/api/v1/office/refunds/${r.id}/actions`, { method: "POST", body: { action: "decide", decision: "approve" } }), "تأیید شد")}>تأیید</Button>
                    <Button size="sm" variant="outline" disabled={busy === `ref-r-${r.id}`} onClick={() => {
                      const reason = prompt("دلیل رد:");
                      run(`ref-r-${r.id}`, () => apiFetch(`/api/v1/office/refunds/${r.id}/actions`, { method: "POST", body: { action: "decide", decision: "reject", reason: reason ?? "" } }), "رد شد");
                    }}>رد</Button>
                  </span>
                )}
                {r.status === "approved" && perms.reconcile && (
                  <Button size="sm" disabled={busy === `ref-p-${r.id}`} onClick={() => run(`ref-p-${r.id}`, () => apiFetch(`/api/v1/office/refunds/${r.id}/actions`, { method: "POST", body: { action: "process" } }), "بازگشت پردازش شد")}>پردازش بازگشت</Button>
                )}
              </div>
            ))}
            {perms.refundPropose && ["verified", "partially_refunded"].includes(d.status) && (
              <div className="mt-3 grid gap-2 rounded-lg border p-3">
                <div className="grid grid-cols-2 gap-2">
                  <div><Label>مبلغ بازگشت</Label><Input value={refund.amountToman} onChange={(e) => setRefund({ ...refund, amountToman: e.target.value })} inputMode="numeric" /></div>
                  <div><Label>دلیل</Label><Input value={refund.reason} onChange={(e) => setRefund({ ...refund, reason: e.target.value })} /></div>
                </div>
                <Button size="sm" variant="outline" disabled={busy === "refund"} onClick={() => run("refund", () => apiFetch("/api/v1/office/refunds", { method: "POST", body: { donationId: d.id, amountToman: refund.amountToman, reason: refund.reason } }), "پیشنهاد بازگشت ثبت شد")}>ثبت پیشنهاد بازگشت</Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">رسید</CardTitle></CardHeader>
          <CardContent className="text-xs">
            {d.receipt ? (
              <div className="rounded-lg bg-muted/40 p-3">
                <p className="ltr-iso text-sm font-bold">{d.receipt.receiptNo}</p>
                <p>{d.receipt.donorLabelFa} — {formatMoney(d.receipt.amountToman)}</p>
                <p className="text-muted-foreground">صدور: {formatJalali(d.receipt.issuedAt, { withTime: true })}</p>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-muted-foreground">رسیدی صادر نشده است.</p>
                {perms.receiptIssue && (
                  <Button size="sm" variant="outline" disabled={busy === "receipt"} onClick={() => run("receipt", () => apiFetch(`/api/v1/office/donations/${d.id}/receipt`, { method: "POST" }), "رسید صادر شد")}>صدور رسید</Button>
                )}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Info({ label, value, href, strong }: { label: string; value: string; href?: string; strong?: boolean }) {
  return (
    <div className="rounded-lg bg-muted/40 px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      {href ? (
        <a href={href} className="text-primary hover:underline">{value}</a>
      ) : (
        <p className={strong ? "font-bold" : ""}>{value}</p>
      )}
    </div>
  );
}
