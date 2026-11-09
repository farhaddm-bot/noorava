"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface LinkedCase { id: string; caseNo: string; title: string; status: string; approvedAmountToman: number | null; collectedAmountToman: number }
interface Detail {
  id: string; campaignNo: string; titleFa: string; descriptionFa: string; coverImagePath: string | null;
  goalAmountToman: number; startAt: string; endAt: string; status: string; statusFa: string; visibility: string;
  targetAudience: string | null; termsFa: string | null; ownerNameFa: string; approvedByNameFa: string | null;
  collectedToman: number; remainingToman: number; percent: number; allowedTransitions: string[];
  linkedCases: LinkedCase[];
}

const ACTION_FA: Record<string, string> = {
  submit: "ارسال برای تأیید", approve: "تأیید و انتشار", reject: "رد و بازگشت به پیش‌نویس",
  pause: "توقف موقت", resume: "ادامه", complete: "پایان کمپین", cancel: "لغو کمپین", archive: "بایگانی",
};
const TRANSITION_PERM: Record<string, string> = {
  submit: "campaign.update", approve: "campaign.publish", reject: "campaign.publish",
  pause: "campaign.update", resume: "campaign.update",
  complete: "campaign.close", cancel: "campaign.close", archive: "campaign.close",
};
const STATUS_FA: Record<string, string> = {
  draft: "پیش‌نویس", pending_approval: "در انتظار تأیید", scheduled: "زمان‌بندی‌شده", active: "فعال",
  paused: "موقتاً متوقف", completed: "پایان‌یافته", cancelled: "لغوشده", archived: "بایگانی",
};

export function CampaignDetailPanel({ campaignId, perms }: { campaignId: string; perms: { update: boolean; publish: boolean; close: boolean } }) {
  const [c, setC] = useState<Detail | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [caseIdInput, setCaseIdInput] = useState("");

  const load = useCallback(() => {
    apiFetch<Detail>(`/api/v1/office/campaigns/${campaignId}`).then(setC).catch(() => setC(null));
  }, [campaignId]);
  useEffect(load, [load]);

  if (!c) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  const canAct = (a: string) => {
    const p = TRANSITION_PERM[a];
    if (p === "campaign.publish") return perms.publish;
    if (p === "campaign.close") return perms.close;
    return perms.update;
  };

  const act = async (action: string) => {
    setBusy(action); setMsg("");
    try {
      const body: Record<string, unknown> = { action };
      if (action === "reject") body.note = prompt("دلیل رد:") ?? "";
      await apiFetch(`/api/v1/office/campaigns/${c.id}/actions`, { method: "POST", body });
      setMsg("انجام شد");
      load();
    } catch (e) {
      setMsg(e instanceof ApiClientError ? e.userMessage : "خطا در انجام عملیات");
    } finally {
      setBusy("");
    }
  };

  const uploadCover = async (file: File) => {
    setBusy("cover"); setMsg("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      await fetch(`/api/v1/office/campaigns/${c.id}/cover`, { method: "POST", body: fd, credentials: "same-origin", headers: { "X-CSRF-Token": document.cookie.match(/nec_csrf=([^;]+)/)?.[1] ? decodeURIComponent(document.cookie.match(/nec_csrf=([^;]+)/)![1]!) : "" } });
      setMsg("جلد به‌روزرسانی شد");
      load();
    } catch {
      setMsg("خطا در بارگذاری تصویر");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="grid gap-4 p-4 md:grid-cols-[220px_1fr]">
          <div className="space-y-3">
            <div className="h-36 overflow-hidden rounded-xl bg-muted">
              {c.coverImagePath ? (
                        <img src={c.coverImagePath} alt={c.titleFa} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-muted-foreground">بدون تصویر جلد</div>
              )}
            </div>
            {perms.update && c.allowedTransitions.length > 0 && (
              <label className="flex cursor-pointer items-center justify-center rounded-lg border border-dashed p-2 text-xs text-muted-foreground hover:bg-muted/40">
                {busy === "cover" ? <Loader2 className="h-4 w-4 animate-spin" /> : "تغییر تصویر جلد"}
                <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && uploadCover(e.target.files[0])} />
              </label>
            )}
          </div>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-lg font-extrabold">{c.titleFa}</h2>
              <Badge variant="outline">{c.statusFa}</Badge>
            </div>
            <p className="text-sm text-muted-foreground">{c.descriptionFa}</p>
            <div className="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <F label="کد" value={c.campaignNo} />
              <F label="مالک" value={c.ownerNameFa} />
              <F label="تأییدکننده" value={c.approvedByNameFa ?? "—"} />
              <F label="بازه" value={`${formatJalali(c.startAt)} — ${formatJalali(c.endAt)}`} />
              <F label="مخاطب" value={c.targetAudience ?? "—"} />
              <F label="دیده‌بانی" value={c.visibility === "public" ? "عمومی" : c.visibility === "private" ? "خصوصی" : "حامیان"} />
            </div>
            <div>
              <div className="mb-1 flex items-center justify-between text-xs">
                <span className="ltr-iso">{formatMoney(c.collectedToman)} از {formatMoney(c.goalAmountToman)}</span>
                <span>{toFaDigits(c.percent)}٪ — مانده: {formatMoney(c.remainingToman)}</span>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-primary" style={{ width: `${c.percent}%` }} />
              </div>
            </div>
            {c.termsFa && <p className="rounded-lg bg-muted/50 p-2 text-[11px] leading-relaxed text-muted-foreground">قواعد کمپین: {c.termsFa}</p>}
          </div>
        </CardContent>
      </Card>

      {msg && <p className="rounded-lg bg-muted px-3 py-2 text-sm">{msg}</p>}

      {c.allowedTransitions.length > 0 && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">اقدامات گردش کار</CardTitle></CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {c.allowedTransitions.map((a) => (
              <Button key={a} size="sm" variant={a === "approve" ? "default" : a === "reject" || a === "cancel" ? "destructive" : "outline"} disabled={!canAct(a) || busy === a} onClick={() => act(a)}>
                {busy === a && <Loader2 className="me-1 h-3 w-3 animate-spin" />}
                {ACTION_FA[a] ?? a}
                {!canAct(a) && <span className="ms-1 text-[10px] text-muted-foreground">(بدون مجوز)</span>}
              </Button>
            ))}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">پرونده‌های پیوندشده</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2 text-xs">
          {c.linkedCases.length === 0 && <p className="text-muted-foreground">پرونده‌ای به این کمپین پیوند نشده است.</p>}
          {c.linkedCases.map((k) => (
            <div key={k.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2">
              <a href={`/office/cases/${k.id}`} className="font-medium text-primary hover:underline ltr-iso">{k.caseNo}</a>
              <span>{k.title}</span>
              <span className="ltr-iso">جمع‌آوری: {formatMoney(k.collectedAmountToman)}{k.approvedAmountToman ? ` / مصوب: ${formatMoney(k.approvedAmountToman)}` : ""}</span>
              {perms.update && (
                <Button size="sm" variant="ghost" onClick={async () => { await apiFetch(`/api/v1/office/campaigns/${c.id}/cases?caseId=${k.id}`, { method: "DELETE" }); load(); }}>حذف پیوند</Button>
              )}
            </div>
          ))}
          {perms.update && (
            <div className="flex gap-2 pt-2">
              <input className="flex-1 rounded-md border bg-transparent px-3 py-2 text-xs" placeholder="شناسهٔ پرونده (case id)" value={caseIdInput} onChange={(e) => setCaseIdInput(e.target.value)} dir="ltr" />
              <Button size="sm" variant="outline" disabled={!caseIdInput.trim()} onClick={async () => {
                try { await apiFetch(`/api/v1/office/campaigns/${c.id}/cases`, { method: "POST", body: { caseIds: [caseIdInput.trim()] } }); setCaseIdInput(""); load(); } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
              }}>پیوند پرونده</Button>
            </div>
          )}
        </CardContent>
      </Card>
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
