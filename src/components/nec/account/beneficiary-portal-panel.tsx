"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, ensureCsrf } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { StatusBadge } from "@/components/nec/shared/status-badge";
import { Loader2, Send, ClipboardList, Wallet, HeartHandshake } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Profile {
  beneficiaryCode: string;
  status: string;
  intakeAt: string;
  employmentStatus: string | null;
  monthlyIncomeToman: number | null;
  housingStatus: string | null;
  educationLevel: string | null;
  healthStatus: string | null;
  skills: string | null;
  person: { firstName: string; lastName: string; phone: string | null; email: string | null; address: string | null; preferredChannel: string | null };
}

interface MyCase {
  id: string;
  caseNo: string;
  title: string;
  categoryCode: string;
  status: string;
  statusFa: string;
  openedAt: string;
  closedAt: string | null;
  approvedAmountToman: number | null;
  paidAmountToman: number;
  timeline: Array<{ to: string; statusFa: string; at: string; reason: string | null }>;
  assistance: Array<{ id: string; kind: string; status: string; amountToman: number | null; disbursedAt: string | null }>;
}

const CAT_FA: Record<string, string> = {
  medical: "درمان", housing: "مسکن", education: "آموزش", livelihood: "امرار معاش",
  essential: "نیازهای ضروری", employment: "اشتغال", equipment: "تجهیزات", emergency: "اضطراری", other: "سایر",
};
const KIND_FA: Record<string, string> = { cash: "نقدی", goods: "کالا", service: "خدمت" };
const EMPLOYMENT_FA: Record<string, string> = {
  unemployed: "بیکار", employed: "شاغل", part_time: "نیمه‌وقت", self_employed: "آزاد",
  retired: "بازنشسته", student: "دانش‌آموز/دانشجو", incapable: "ناتوان از کار", other: "سایر",
};
const HOUSING_FA: Record<string, string> = {
  owned: "ملکی", rented: "استیجاری", family: "در منزل اقوام", temporary: "موقت",
  homeless: "بی‌خانمان", other: "سایر",
};
const EDUCATION_FA: Record<string, string> = {
  illiterate: "بی‌سواد", primary: "ابتدایی", middle: "متوسطه اول", high_school: "متوسطه دوم",
  diploma: "دیپلم", university: "دانشگاهی", other: "سایر",
};
const CHANNEL_FA: Record<string, string> = {
  sms: "پیامک", call: "تماس تلفنی", email: "ایمیل", in_person: "حضوری", none: "بدون ترجیح",
};

/** همراه نور self-service — own profile, case statuses, document submission, update requests. */
export function BeneficiaryPortalPanel() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [cases, setCases] = useState<MyCase[] | null>(null);
  const [missing, setMissing] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [updateForm, setUpdateForm] = useState({ phone: "", email: "", address: "", preferredChannel: "none", note: "" });
  const [docKind, setDocKind] = useState("other");
  const [pending, setPending] = useState(false);

  const load = useCallback(() => {
    apiFetch<Profile>("/api/v1/public/me/beneficiary")
      .then(setProfile)
      .catch(() => setMissing(true));
    apiFetch<MyCase[]>("/api/v1/public/me/cases")
      .then(setCases)
      .catch(() => setCases([]));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function submitUpdate(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setMsg(null);
    try {
      await ensureCsrf();
      await apiFetch("/api/v1/public/me/update-requests", {
        method: "POST",
        body: {
          payload: {
            ...(updateForm.phone ? { phone: updateForm.phone } : {}),
            ...(updateForm.email ? { email: updateForm.email } : {}),
            ...(updateForm.address ? { address: updateForm.address } : {}),
            ...(updateForm.preferredChannel !== "none" ? { preferredChannel: updateForm.preferredChannel } : {}),
          },
          note: updateForm.note || undefined,
        },
      });
      setMsg({ kind: "ok", text: "درخواست شما ثبت شد و پس از بررسی کارشناس اعمال می‌شود." });
      setUpdateForm({ phone: "", email: "", address: "", preferredChannel: "none", note: "" });
    } catch {
      setMsg({ kind: "err", text: "ثبت درخواست ناموفق بود." });
    } finally {
      setPending(false);
    }
  }

  async function submitDoc() {
    const file = (document.getElementById("ben-doc-file") as HTMLInputElement | null)?.files?.[0];
    if (!file) {
      setMsg({ kind: "err", text: "فایلی انتخاب نشده است." });
      return;
    }
    setPending(true);
    setMsg(null);
    try {
      await ensureCsrf();
      const form = new FormData();
      form.set("file", file);
      form.set("kind", docKind);
      const res = await fetch("/api/v1/public/me/documents", {
        method: "POST",
        headers: { "X-CSRF-Token": getCsrf() },
        credentials: "same-origin",
        body: form,
      });
      if (!res.ok) throw new Error("ناموفق");
      setMsg({ kind: "ok", text: "سند شما دریافت شد و در انتظار بررسی کارشناس است." });
      const input = document.getElementById("ben-doc-file") as HTMLInputElement | null;
      if (input) input.value = "";
    } catch {
      setMsg({ kind: "err", text: "بارگذاری ناموفق بود — فایل PDF/تصویر تا ۱۰ مگابایت." });
    } finally {
      setPending(false);
    }
  }

  if (missing) {
    return (
      <Card>
        <CardContent className="py-12 text-center">
          <HeartHandshake className="mx-auto h-8 w-8 text-brand-accent" />
          <p className="mt-3 font-bold">پرونده «همراه نور» برای حساب شما یافت نشد.</p>
          <p className="mt-1 text-sm text-muted-foreground">
            اگر تحت حمایت خیریه هستید، از طریق دفتر خیریه یا فرم‌های «روش‌های کمک» سایت ثبت‌نام کنید تا حساب شما به پرونده‌تان متصل شود.
          </p>
        </CardContent>
      </Card>
    );
  }

  if (!profile) {
    return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div className="space-y-6">
      {msg && (
        <Alert variant={msg.kind === "ok" ? "default" : "destructive"} className={msg.kind === "ok" ? "border-state-success/40" : ""}>
          <AlertDescription>{msg.text}</AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center justify-between text-base">
            <span>پروفایل من</span>
            <Badge variant="outline" className="font-normal ltr-iso">{profile.beneficiaryCode}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 text-sm sm:grid-cols-2">
          <Row label="نام" value={`${profile.person.firstName} ${profile.person.lastName}`} />
          <Row label="وضعیت" value={<StatusBadge family="beneficiary" value={profile.status} />} />
          <Row label="موبایل" value={<span className="ltr-iso">{profile.person.phone ?? "—"}</span>} />
          <Row label="ایمیل" value={<span className="ltr-iso">{profile.person.email ?? "—"}</span>} />
          <Row label="نشانی" value={profile.person.address ?? "—"} />
          <Row label="اشتغال" value={profile.employmentStatus ? (EMPLOYMENT_FA[profile.employmentStatus] ?? profile.employmentStatus) : "—"} />
          <Row label="مسکن" value={profile.housingStatus ? (HOUSING_FA[profile.housingStatus] ?? profile.housingStatus) : "—"} />
          <Row label="تحصیلات" value={profile.educationLevel ? (EDUCATION_FA[profile.educationLevel] ?? profile.educationLevel) : "—"} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base"><ClipboardList className="h-4 w-4 text-primary" /> پرونده‌های حمایتی من</CardTitle>
          <CardDescription>
            وضعیت پرونده‌ها فقط خواندنی است؛ ارزیابی‌ها و تصمیم‌گیری توسط کارشناسان خیریه انجام می‌شود.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {cases === null && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
          {cases?.length === 0 && <p className="text-sm text-muted-foreground">پرونده‌ای ثبت نشده است.</p>}
          {cases?.map((c) => (
            <div key={c.id} className="rounded-2xl border p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold ltr-iso">{c.caseNo}</span>
                <span>{c.title}</span>
                <StatusBadge family="case" value={c.status} label={c.statusFa} />
              </div>
              <p className="mt-1 text-xs text-muted-foreground">
                {CAT_FA[c.categoryCode] ?? c.categoryCode} · ثبت: {formatJalali(c.openedAt)}
                {c.closedAt ? ` · بستن: ${formatJalali(c.closedAt)}` : ""}
              </p>
              {c.approvedAmountToman != null && (
                <p className="mt-1 text-xs">
                  سهمیه مصوب: <span className="font-bold ltr-iso">{formatMoney(c.approvedAmountToman)}</span>
                  {" · "}پرداخت‌شده: <span className="ltr-iso">{formatMoney(c.paidAmountToman)}</span>
                </p>
              )}
              {/* Timeline */}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {c.timeline.slice(0, 8).map((t, i) => (
                  <Badge key={i} variant="outline" className="text-[10px] font-normal">
                    {t.statusFa} · {formatJalali(t.at)}
                  </Badge>
                ))}
              </div>
              {c.assistance.length > 0 && (
                <div className="mt-2 space-y-1 border-t pt-2">
                  {c.assistance.map((a) => (
                    <p key={a.id} className="flex items-center gap-2 text-xs">
                      <Wallet className="h-3.5 w-3.5 text-primary" />
                      کمک {KIND_FA[a.kind] ?? a.kind}
                      {a.amountToman != null && ` · ${formatMoney(a.amountToman)}`}
                      {a.disbursedAt && ` · پرداخت ${formatJalali(a.disbursedAt)}`}
                    </p>
                  ))}
                </div>
              )}
            </div>
          ))}
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">ارسال سند</CardTitle>
            <CardDescription>مدارک شما خصوصی ذخیره می‌شود و فقط کارشناس مجاز آن را می‌بیند.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <Select value={docKind} onValueChange={setDocKind}>
              <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="identity">هویتی</SelectItem>
                <SelectItem value="medical">پزشکی</SelectItem>
                <SelectItem value="financial">مالی</SelectItem>
                <SelectItem value="other">سایر</SelectItem>
              </SelectContent>
            </Select>
            <input id="ben-doc-file" type="file" accept=".pdf,.jpg,.jpeg,.png,.webp"
              className="file:me-3 file:rounded-lg file:border-0 file:bg-secondary file:px-3 file:py-1.5 file:text-sm file:text-secondary-foreground" />
            <Button onClick={submitDoc} disabled={pending}>
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} ارسال سند
            </Button>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">درخواست تغییر اطلاعات پروفایل</CardTitle>
            <CardDescription>تغییرات پس از تأیید کارشناس اعمال می‌شود (حفظ یکپارچگی سوابق).</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submitUpdate} className="space-y-3">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label>موبایل جدید</Label>
                  <Input dir="ltr" className="text-left" placeholder="09xxxxxxxxx" value={updateForm.phone} onChange={(e) => setUpdateForm((f) => ({ ...f, phone: e.target.value }))} />
                </div>
                <div className="space-y-1.5">
                  <Label>ایمیل جدید</Label>
                  <Input dir="ltr" className="text-left" type="email" value={updateForm.email} onChange={(e) => setUpdateForm((f) => ({ ...f, email: e.target.value }))} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>نشانی جدید</Label>
                <Input value={updateForm.address} onChange={(e) => setUpdateForm((f) => ({ ...f, address: e.target.value }))} maxLength={500} />
              </div>
              <div className="space-y-1.5">
                <Label>کانال ترجیحی</Label>
                <Select value={updateForm.preferredChannel} onValueChange={(v) => setUpdateForm((f) => ({ ...f, preferredChannel: v }))}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">بدون تغییر</SelectItem>
                    <SelectItem value="sms">پیامک</SelectItem>
                    <SelectItem value="call">تماس</SelectItem>
                    <SelectItem value="email">ایمیل</SelectItem>
                    <SelectItem value="in_person">حضوری</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>توضیح</Label>
                <Input value={updateForm.note} onChange={(e) => setUpdateForm((f) => ({ ...f, note: e.target.value }))} maxLength={500} />
              </div>
              <Button type="submit" disabled={pending}>ارسال درخواست</Button>
            </form>
          </CardContent>
        </Card>
      </div>

      <p className="text-center text-xs text-muted-foreground">
        {toFaDigits("")} برای هر پرسش، از بخش اعلان‌ها یا تماس با خیریه استفاده کنید.
      </p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b pb-2 last:border-0">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-left">{value}</span>
    </div>
  );
}

function getCsrf(): string {
  const m = document.cookie.match(/(?:^|;\s*)nec_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]!) : "";
}
