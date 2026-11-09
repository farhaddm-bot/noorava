"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, ensureCsrf, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Loader2, Save, ShieldQuestion } from "lucide-react";
import { formatMoney } from "@/lib/money";

interface DuplicateMatch {
  person: { id: string; firstName: string; lastName: string; nationalId: string | null; phone: string | null };
  score: number;
  matchedRules: Array<{ field: string; weight: number }>;
}

const RELATIONS = [
  ["donor", "خیر"], ["customer", "مشتری"], ["beneficiary", "همراه نور"],
  ["employee", "کارمند"], ["volunteer", "داوطلب"], ["corporate_representative", "نماینده سازمانی"], ["other", "سایر"],
] as const;
const CHANNELS = [["sms", "پیامک"], ["call", "تماس"], ["email", "ایمیل"], ["in_person", "حضوری"], ["none", "بدون ترجیح"]] as const;
const SOURCES = [["public_portal", "پرتال عمومی"], ["office", "دفتر خیریه"], ["walk_in", "مراجعه حضوری"], ["campaign", "کمپین"], ["referral", "معرفی"], ["other", "سایر"]] as const;

/** Create person with live duplicate detection (configurable rules). */
export function CreatePersonForm() {
  const router = useRouter();
  const [form, setForm] = useState({ firstName: "", lastName: "", nationalId: "", phone: "", email: "", address: "", birthDate: "" });
  const [channel, setChannel] = useState("none");
  const [source, setSource] = useState("office");
  const [relations, setRelations] = useState<string[]>([]);
  const [tags, setTags] = useState("");
  const [dupes, setDupes] = useState<DuplicateMatch[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const checkDupes = useCallback(async () => {
    if (form.firstName.trim().length < 2 || form.lastName.trim().length < 2) {
      setDupes(null);
      return;
    }
    setChecking(true);
    try {
      const params = new URLSearchParams({ firstName: form.firstName.trim(), lastName: form.lastName.trim() });
      if (form.nationalId) params.set("nationalId", form.nationalId);
      if (form.phone) params.set("phone", form.phone);
      if (form.email) params.set("email", form.email);
      const data = await apiFetch<{ duplicates: DuplicateMatch[] }>(`/api/v1/office/people/duplicates?${params.toString()}`);
      setDupes(data.duplicates);
    } catch {
      setDupes(null);
    } finally {
      setChecking(false);
    }
  }, [form]);

  useEffect(() => {
    const t = setTimeout(() => {
      checkDupes().catch(() => undefined);
    }, 400);
    return () => clearTimeout(t);
  }, [checkDupes]);

  async function submit(force: boolean) {
    setError(null);
    setPending(true);
    try {
      await ensureCsrf();
      const res = await fetch(`/api/v1/office/people${force ? "?force=true" : ""}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": getCsrf() },
        credentials: "same-origin",
        body: JSON.stringify({
          ...form,
          nationalId: form.nationalId || undefined,
          phone: form.phone || undefined,
          email: form.email || undefined,
          address: form.address || undefined,
          birthDate: form.birthDate || undefined,
          preferredChannel: channel,
          registrationSource: source,
          relations,
          tags: tags.split(/[,،]/).map((t) => t.trim()).filter(Boolean),
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok: true; data: { personId: string } }
        | { ok: false; error: { userMessage: string } }
        | null;
      if (res.status === 409 && json && json.ok === false) {
        setError(json.error.userMessage);
        return;
      }
      if (!res.ok || !json || json.ok === false) {
        setError(json && json.ok === false ? json.error.userMessage : "خطای غیرمنتظره.");
        return;
      }
      router.push(`/office/people/${json.data.personId}`);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); void submit(dupes ? dupes.length === 0 : true); }} className="space-y-6">
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

      {dupes !== null && dupes.length > 0 && (
        <Alert className="border-state-warning/50 bg-state-warning/5">
          <AlertDescription>
            <p className="mb-2 flex items-center gap-1.5 font-bold"><ShieldQuestion className="h-4 w-4" /> شباهت با پرونده‌های موجود شناسایی شد — پیش از ادامه بررسی کنید:</p>
            <ul className="space-y-1.5">
              {dupes.map((d) => (
                <li key={d.person.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-card px-3 py-2 text-sm">
                  <span>
                    <a href={`/office/people/${d.person.id}`} className="font-bold text-primary hover:underline">
                      {d.person.firstName} {d.person.lastName}
                    </a>
                    <span className="ms-2 text-xs text-muted-foreground ltr-iso">{d.person.phone ?? d.person.nationalId ?? ""}</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    {d.matchedRules.map((r) => (
                      <Badge key={r.field} variant="outline" className="text-[10px] font-normal ltr-iso">{r.field}</Badge>
                    ))}
                    <Badge className="bg-state-warning/10 text-state-warning font-normal">امتیاز {formatMoney(0).slice(0, 0)}{d.score}</Badge>
                  </span>
                </li>
              ))}
            </ul>
            <Button type="button" variant="outline" size="sm" className="mt-3" disabled={pending} onClick={() => void submit(true)}>
              با وجود شباهت، شخص جدید بساز
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">اطلاعات هویتی</CardTitle>
          <CardDescription>تشخیص تکراری‌ها با قواعد قابل‌پیکربندی (کد ملی، موبایل، ایمیل، نام مشابه) به‌صورت زنده اجرا می‌شود.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="firstName">نام</Label>
            <Input id="firstName" required minLength={2} value={form.firstName} onChange={(e) => set("firstName", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lastName">نام خانوادگی</Label>
            <Input id="lastName" required minLength={2} value={form.lastName} onChange={(e) => set("lastName", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nationalId">کد ملی (اختیاری — محرمانه)</Label>
            <Input id="nationalId" dir="ltr" className="text-left" inputMode="numeric" maxLength={10} value={form.nationalId} onChange={(e) => set("nationalId", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="phone">موبایل</Label>
            <Input id="phone" dir="ltr" className="text-left" placeholder="09xxxxxxxxx" value={form.phone} onChange={(e) => set("phone", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email">ایمیل</Label>
            <Input id="email" dir="ltr" className="text-left" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="birthDate">تاریخ تولد (میلادی)</Label>
            <Input id="birthDate" dir="ltr" className="text-left" type="date" value={form.birthDate} onChange={(e) => set("birthDate", e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="address">نشانی</Label>
            <Input id="address" value={form.address} onChange={(e) => set("address", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>کانال ارتباطی ترجیحی</Label>
            <Select value={channel} onValueChange={setChannel}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {CHANNELS.map(([code, label]) => <SelectItem key={code} value={code}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>منبع ثبت</Label>
            <Select value={source} onValueChange={setSource}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {SOURCES.map(([code, label]) => <SelectItem key={code} value={code}>{label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">نسبت‌ها و برچسب‌ها</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {RELATIONS.map(([code, label]) => (
              <Label key={code} className="flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs hover:bg-muted/40">
                <Checkbox
                  checked={relations.includes(code)}
                  onCheckedChange={(v) => setRelations((p) => (v ? [...p, code] : p.filter((x) => x !== code)))}
                />
                {label}
              </Label>
            ))}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="tags">برچسب‌ها (با ویرگول جدا کنید)</Label>
            <Input id="tags" placeholder="مثلاً: ساکن تهران، نخبه، نیازمند اسکان" value={tags} onChange={(e) => setTags(e.target.value)} />
          </div>
        </CardContent>
      </Card>

      <Button type="submit" disabled={pending || (dupes !== null && dupes.length > 0 && false)}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
        ثبت شخص در دفتر
      </Button>
      {checking && <span className="text-xs text-muted-foreground">در حال بررسی مغایرت…</span>}
    </form>
  );
}

function getCsrf(): string {
  const m = document.cookie.match(/(?:^|;\s*)nec_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]!) : "";
}
