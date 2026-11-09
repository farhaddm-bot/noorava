"use client";

import { useState } from "react";
import Link from "next/link";
import { ensureCsrf, apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Loader2, HeartHandshake, ShieldCheck } from "lucide-react";
import { formatMoney, groupDigits } from "@/lib/money";
import { toFaDigits } from "@/lib/jalali";

interface PublicCampaign {
  id: string; campaignNo: string; titleFa: string; descriptionFa: string; coverImagePath: string | null;
  goalAmountToman: number; collectedToman: number; percent: number; donationOptionsToman: number[]; daysLeft: number; donationCount: number;
}

const PRESETS = [200_000, 500_000, 1_000_000, 2_000_000, 5_000_000];

export function DonateForm({ campaigns }: { campaigns: PublicCampaign[] }) {
  const [type, setType] = useState<"general" | "campaign">(campaigns.length ? "campaign" : "general");
  const [campaignId, setCampaignId] = useState(campaigns[0]?.id ?? "");
  const [amount, setAmount] = useState("500000");
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [guest, setGuest] = useState({ firstName: "", lastName: "", phone: "", email: "" });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    setLoading(true); setError("");
    try {
      await ensureCsrf();
      const payload: Record<string, unknown> = {
        amountToman: amount,
        type,
        isAnonymous,
      };
      if (type === "campaign") payload.campaignId = campaignId;
      if (!guest.firstName.trim()) payload.guest = undefined;
      else payload.guest = { firstName: guest.firstName.trim(), lastName: guest.lastName.trim() || "—", phone: guest.phone.trim(), email: guest.email.trim() || undefined };
      const res = await apiFetch<{ paymentUrl: string; donationNo: string }>("/api/v1/public/donations/intent", { method: "POST", body: payload });
      window.location.href = res.paymentUrl;
    } catch (e) {
      setError(e instanceof ApiClientError ? e.userMessage : "خطا در ایجاد پرداخت");
      setLoading(false);
    }
  };

  return (
    <Card className="border-primary/20">
      <CardContent className="space-y-4 p-5">
        {campaigns.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setType("campaign")} className={`rounded-xl border p-3 text-sm transition-colors ${type === "campaign" ? "border-primary bg-primary/5 font-bold" : "hover:bg-muted/50"}`}>
              کمک به کمپین
            </button>
            <button onClick={() => setType("general")} className={`rounded-xl border p-3 text-sm transition-colors ${type === "general" ? "border-primary bg-primary/5 font-bold" : "hover:bg-muted/50"}`}>
              کمک عمومی
            </button>
          </div>
        )}

        {type === "campaign" && campaigns.length > 0 && (
          <div>
            <Label>کمپین</Label>
            <div className="mt-1 grid gap-2">
              {campaigns.map((c) => (
                <button key={c.id} onClick={() => setCampaignId(c.id)} className={`rounded-lg border p-3 text-start text-sm transition-colors ${campaignId === c.id ? "border-primary bg-primary/5" : "hover:bg-muted/50"}`}>
                  <span className="font-bold">{c.titleFa}</span>
                  <span className="ms-2 text-xs text-muted-foreground ltr-iso">{formatMoney(c.collectedToman)} / {formatMoney(c.goalAmountToman)}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <div>
          <Label>مبلغ (تومان)</Label>
          <div className="mt-1 flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button key={p} onClick={() => setAmount(String(p))} className={`rounded-full border px-3 py-1.5 text-xs ltr-iso ${amount === String(p) ? "border-primary bg-primary/5 font-bold" : "text-muted-foreground"}`}>
                {toFaDigits(groupDigits(p))}
              </button>
            ))}
          </div>
          <Input className="mt-2" value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="numeric" dir="ltr" />
        </div>

        <div className="rounded-xl border p-3">
          <p className="mb-2 text-xs text-muted-foreground">مشخصات خیر (اختیاری — بدون حساب هم می‌توانید کمک کنید)</p>
          <div className="grid grid-cols-2 gap-2">
            <Input placeholder="نام" value={guest.firstName} onChange={(e) => setGuest({ ...guest, firstName: e.target.value })} />
            <Input placeholder="نام خانوادگی" value={guest.lastName} onChange={(e) => setGuest({ ...guest, lastName: e.target.value })} />
            <Input placeholder="موبایل 09…" value={guest.phone} onChange={(e) => setGuest({ ...guest, phone: e.target.value })} dir="ltr" />
            <Input placeholder="ایمیل (اختیاری)" value={guest.email} onChange={(e) => setGuest({ ...guest, email: e.target.value })} dir="ltr" />
          </div>
          <div className="mt-3 flex items-center justify-between rounded-lg bg-muted/50 p-2">
            <label htmlFor="anon-donate" className="text-xs">کمک من ناشناس باشد (بدون نمایش نام در فهرست عمومی)</label>
            <Switch id="anon-donate" checked={isAnonymous} onCheckedChange={setIsAnonymous} />
          </div>
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <Button className="w-full" size="lg" onClick={submit} disabled={loading || !amount}>
          {loading ? <Loader2 className="me-2 h-5 w-5 animate-spin" /> : <HeartHandshake className="me-2 h-5 w-5" />}
          پرداخت {amount ? formatMoney(Number(amount)) : ""}
        </Button>
        <p className="flex items-center justify-center gap-1 text-[11px] text-muted-foreground">
          <ShieldCheck className="h-3 w-3" /> درگاه آزمایشی «بانک آینده‌نگر» — بدون انتقال پول واقعی (حالت آزمایشی مستندشده)
        </p>
        <p className="text-center text-[11px] text-muted-foreground">
          حساب دارید؟ <Link href="/login" className="text-primary hover:underline">وارد شوید</Link> تا کمک‌ها در پرتال شما ثبت شود.
        </p>
      </CardContent>
    </Card>
  );
}

export function CampaignCard({ campaign }: { campaign: PublicCampaign }) {
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      {campaign.coverImagePath && (
        <img src={campaign.coverImagePath} alt={campaign.titleFa} className="h-32 w-full object-cover" />
      )}
      <div className="space-y-2 p-4">
        <h3 className="text-sm font-bold">{campaign.titleFa}</h3>
        <p className="line-clamp-2 text-xs text-muted-foreground">{campaign.descriptionFa}</p>
        <div className="h-2 overflow-hidden rounded-full bg-muted">
          <div className="h-full bg-primary" style={{ width: `${campaign.percent}%` }} />
        </div>
        <div className="flex justify-between text-[11px] text-muted-foreground">
          <span className="ltr-iso">{formatMoney(campaign.collectedToman)} از {formatMoney(campaign.goalAmountToman)}</span>
          <span>{toFaDigits(campaign.percent)}٪ · {toFaDigits(campaign.daysLeft)} روز مانده</span>
        </div>
      </div>
    </div>
  );
}
