"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, ensureCsrf, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, Save } from "lucide-react";

const EMPLOYMENT = [["unemployed", "بیکار"], ["employed", "شاغل"], ["part_time", "نیمه‌وقت"], ["self_employed", "آزاد"], ["retired", "بازنشسته"], ["student", "دانش‌آموز/دانشجو"], ["incapable", "ناتوان از کار"], ["other", "سایر"]] as const;
const HOUSING = [["owned", "ملکی"], ["rented", "استیجاری"], ["family", "اقوام"], ["temporary", "موقت"], ["homeless", "بی‌خانمان"], ["other", "سایر"]] as const;
const EDUCATION = [["illiterate", "بی‌سواد"], ["primary", "ابتدایی"], ["middle", "متوسطه اول"], ["high_school", "متوسطه دوم"], ["diploma", "دیپلم"], ["university", "دانشگاهی"], ["other", "سایر"]] as const;

interface Profile {
  version: number;
  employmentStatus: string | null;
  employerName: string | null;
  monthlyIncomeToman: number | null;
  monthlyExpenseToman: number | null;
  housingStatus: string | null;
  housingNotes: string | null;
  educationLevel: string | null;
  educationNotes: string | null;
  healthStatus: string | null;
  healthNotes: string | null;
  socialCircumstances: string | null;
  economicCircumstances: string | null;
  skills: string | null;
  existingSupportSources: string | null;
  needsSummary: string | null;
  sensitiveMasked: boolean;
}

export function EditBeneficiaryForm({ beneficiaryId }: { beneficiaryId: string }) {
  const router = useRouter();
  const [p, setProfile] = useState<Profile | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    apiFetch<Profile>(`/api/v1/office/beneficiaries/${beneficiaryId}`).then(setProfile).catch(() => setProfile(null));
  }, [beneficiaryId]);
  useEffect(() => {
    load();
  }, [load]);

  const set = (k: keyof Profile, v: string | number | null) =>
    setProfile((f) => (f ? { ...f, [k]: v } : f));

  if (!p) return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      await ensureCsrf();
      await apiFetch(`/api/v1/office/beneficiaries/${beneficiaryId}`, {
        method: "PATCH",
        body: {
          version: p!.version,
          employmentStatus: p!.employmentStatus ?? undefined,
          employerName: p!.employerName ?? undefined,
          monthlyIncomeToman: p!.monthlyIncomeToman ?? undefined,
          monthlyExpenseToman: p!.monthlyExpenseToman ?? undefined,
          housingStatus: p!.housingStatus ?? undefined,
          housingNotes: p!.housingNotes ?? undefined,
          educationLevel: p!.educationLevel ?? undefined,
          educationNotes: p!.educationNotes ?? undefined,
          healthStatus: p!.healthStatus ?? undefined,
          healthNotes: p!.healthNotes ?? undefined,
          socialCircumstances: p!.socialCircumstances ?? undefined,
          economicCircumstances: p!.economicCircumstances ?? undefined,
          skills: p!.skills ?? undefined,
          existingSupportSources: p!.existingSupportSources ?? undefined,
          needsSummary: p!.needsSummary ?? undefined,
        },
      });
      router.push(`/office/beneficiaries/${beneficiaryId}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.userMessage : "خطای غیرمنتظره.");
    } finally {
      setPending(false);
    }
  }

  const Sel = ({ label, value, options, k }: { label: string; value: string | null; options: readonly (readonly [string, string])[]; k: keyof Profile }) => (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <select
        value={value ?? ""}
        onChange={(e) => set(k, e.target.value || null)}
        className="h-9 w-full rounded-xl border bg-card px-3 text-sm"
      >
        <option value="">—</option>
        {options.map(([c, l]) => <option key={c} value={c}>{l}</option>)}
      </select>
    </div>
  );

  return (
    <form onSubmit={submit} className="space-y-6">
      {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
      {p.sensitiveMasked && (
        <p className="rounded-lg bg-state-warning/10 px-3 py-2 text-xs text-state-warning">
          فیلدهای محدود برای نقش شما پنهان است — ذخیره فرم مقدار آن‌ها را تغییر نمی‌دهد.
        </p>
      )}
      <Card>
        <CardHeader><CardTitle className="text-base">ویرایش پروفایل همراه نور</CardTitle></CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <Sel label="اشتغال" value={p.employmentStatus} options={EMPLOYMENT} k="employmentStatus" />
          <div className="space-y-1.5">
            <Label>کارفرما</Label>
            <Input value={p.employerName ?? ""} onChange={(e) => set("employerName", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>درآمد ماهانه (تومان)</Label>
            <Input dir="ltr" className="text-left" inputMode="numeric" value={p.monthlyIncomeToman ?? ""} onChange={(e) => set("monthlyIncomeToman", e.target.value ? Number(e.target.value.replace(/[^\d]/g, "")) : null)} />
          </div>
          <div className="space-y-1.5">
            <Label>هزینه ماهانه (تومان)</Label>
            <Input dir="ltr" className="text-left" inputMode="numeric" value={p.monthlyExpenseToman ?? ""} onChange={(e) => set("monthlyExpenseToman", e.target.value ? Number(e.target.value.replace(/[^\d]/g, "")) : null)} />
          </div>
          <Sel label="مسکن" value={p.housingStatus} options={HOUSING} k="housingStatus" />
          <Sel label="تحصیلات" value={p.educationLevel} options={EDUCATION} k="educationLevel" />
          <div className="space-y-1.5 sm:col-span-2"><Label>مهارت‌ها</Label><Input value={p.skills ?? ""} onChange={(e) => set("skills", e.target.value)} /></div>
          <div className="space-y-1.5 sm:col-span-2"><Label>منابع حمایتی دیگر</Label><Input value={p.existingSupportSources ?? ""} onChange={(e) => set("existingSupportSources", e.target.value)} /></div>
          {!p.sensitiveMasked && (
            <>
              <div className="space-y-1.5 sm:col-span-2"><Label>وضعیت سلامت (محدود)</Label><Input value={p.healthStatus ?? ""} onChange={(e) => set("healthStatus", e.target.value)} /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label>یادداشت سلامت (محدود)</Label><Input value={p.healthNotes ?? ""} onChange={(e) => set("healthNotes", e.target.value)} /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label>شرایط اجتماعی (محدود)</Label><Input value={p.socialCircumstances ?? ""} onChange={(e) => set("socialCircumstances", e.target.value)} /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label>شرایط اقتصادی (محدود)</Label><Input value={p.economicCircumstances ?? ""} onChange={(e) => set("economicCircumstances", e.target.value)} /></div>
              <div className="space-y-1.5 sm:col-span-2"><Label>ارزیابی نیاز (محدود)</Label><Input value={p.needsSummary ?? ""} onChange={(e) => set("needsSummary", e.target.value)} /></div>
            </>
          )}
        </CardContent>
      </Card>
      <div className="flex gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} ذخیره
        </Button>
        <Button type="button" variant="ghost" onClick={() => router.push(`/office/beneficiaries/${beneficiaryId}`)}>انصراف</Button>
      </div>
    </form>
  );

}
