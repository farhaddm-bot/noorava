"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, ensureCsrf, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Loader2, Save } from "lucide-react";

const EMPLOYMENT = [["unemployed", "بیکار"], ["employed", "شاغل"], ["part_time", "نیمه‌وقت"], ["self_employed", "آزاد"], ["retired", "بازنشسته"], ["student", "دانش‌آموز/دانشجو"], ["incapable", "ناتوان از کار"], ["other", "سایر"]] as const;
const HOUSING = [["owned", "ملکی"], ["rented", "استیجاری"], ["family", "اقوام"], ["temporary", "موقت"], ["homeless", "بی‌خانمان"], ["other", "سایر"]] as const;
const EDUCATION = [["illiterate", "بی‌سواد"], ["primary", "ابتدایی"], ["middle", "متوسطه اول"], ["high_school", "متوسطه دوم"], ["diploma", "دیپلم"], ["university", "دانشگاهی"], ["other", "سایر"]] as const;

/** Beneficiary registration: pick an existing person or create one inline. */
export function CreateBeneficiaryForm() {
  const router = useRouter();
  const [mode, setMode] = useState<"existing" | "new">("existing");
  const [personQuery, setPersonQuery] = useState("");
  const [personResults, setPersonResults] = useState<Array<{ id: string; firstName: string; lastName: string; phone: string | null }>>([]);
  const [personId, setPersonId] = useState("");
  const [newPerson, setNewPerson] = useState({ firstName: "", lastName: "", nationalId: "", phone: "", email: "", address: "" });
  const [profile, setProfile] = useState({
    employmentStatus: "", employerName: "", monthlyIncome: "", monthlyExpense: "",
    housingStatus: "", housingNotes: "", educationLevel: "", educationNotes: "",
    healthStatus: "", healthNotes: "", socialCircumstances: "", economicCircumstances: "",
    skills: "", existingSupportSources: "", needsSummary: "",
  });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setP = (k: keyof typeof profile, v: string) => setProfile((f) => ({ ...f, [k]: v }));

  async function searchPersons() {
    if (personQuery.trim().length < 2) {
      setPersonResults([]);
      return;
    }
    const rows = await apiFetch<Array<{ id: string; firstName: string; lastName: string; phone: string | null }>>(
      `/api/v1/office/people?q=${encodeURIComponent(personQuery.trim())}&pageSize=10`,
    );
    setPersonResults(rows);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      await ensureCsrf();
      const body = {
        ...(mode === "existing" ? { personId } : { newPerson: { ...newPerson, nationalId: newPerson.nationalId || undefined, phone: newPerson.phone || undefined, email: newPerson.email || undefined, address: newPerson.address || undefined } }),
        ...(profile.employmentStatus ? { employmentStatus: profile.employmentStatus } : {}),
        ...(profile.employerName ? { employerName: profile.employerName } : {}),
        ...(profile.monthlyIncome ? { monthlyIncomeToman: Number(profile.monthlyIncome.replace(/[^\d]/g, "")) } : {}),
        ...(profile.monthlyExpense ? { monthlyExpenseToman: Number(profile.monthlyExpense.replace(/[^\d]/g, "")) } : {}),
        ...(profile.housingStatus ? { housingStatus: profile.housingStatus } : {}),
        ...(profile.housingNotes ? { housingNotes: profile.housingNotes } : {}),
        ...(profile.educationLevel ? { educationLevel: profile.educationLevel } : {}),
        ...(profile.educationNotes ? { educationNotes: profile.educationNotes } : {}),
        ...(profile.healthStatus ? { healthStatus: profile.healthStatus } : {}),
        ...(profile.healthNotes ? { healthNotes: profile.healthNotes } : {}),
        ...(profile.socialCircumstances ? { socialCircumstances: profile.socialCircumstances } : {}),
        ...(profile.economicCircumstances ? { economicCircumstances: profile.economicCircumstances } : {}),
        ...(profile.skills ? { skills: profile.skills } : {}),
        ...(profile.existingSupportSources ? { existingSupportSources: profile.existingSupportSources } : {}),
        ...(profile.needsSummary ? { needsSummary: profile.needsSummary } : {}),
      };
      const result = await apiFetch<{ beneficiaryId: string }>("/api/v1/office/beneficiaries", { method: "POST", body });
      router.push(`/office/beneficiaries/${result.beneficiaryId}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.userMessage : "خطای غیرمنتظره.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">شخص</CardTitle>
          <CardDescription>از دفتر اشخاص انتخاب کنید یا شخص جدید بسازید — رکورد تکراری ساخته نمی‌شود.</CardDescription>
        </CardHeader>
        <CardContent>
          <Tabs value={mode} onValueChange={(v) => setMode(v as "existing" | "new")}>
            <TabsList>
              <TabsTrigger value="existing">انتخاب از دفتر</TabsTrigger>
              <TabsTrigger value="new">شخص جدید</TabsTrigger>
            </TabsList>
            <TabsContent value="existing" className="space-y-3 pt-3">
              <div className="flex gap-2">
                <Input placeholder="نام یا موبایل شخص…" value={personQuery} onChange={(e) => setPersonQuery(e.target.value)} />
                <Button type="button" variant="outline" onClick={() => searchPersons().catch(() => undefined)}>جستجو</Button>
              </div>
              {personResults.length > 0 && (
                <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-xl border p-2">
                  {personResults.map((p) => (
                    <label key={p.id} className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-sm ${personId === p.id ? "border-primary bg-secondary" : "hover:bg-muted/40"}`}>
                      <span className="flex items-center gap-2">
                        <input type="radio" name="person" checked={personId === p.id} onChange={() => setPersonId(p.id)} />
                        {p.firstName} {p.lastName}
                      </span>
                      <span className="text-xs text-muted-foreground ltr-iso">{p.phone ?? ""}</span>
                    </label>
                  ))}
                </div>
              )}
              {personResults.length === 0 && personQuery.trim().length >= 2 && (
                <p className="text-xs text-muted-foreground">نتیجه‌ای یافت نشد — حالت «شخص جدید» را انتخاب کنید.</p>
              )}
            </TabsContent>
            <TabsContent value="new" className="grid gap-4 pt-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>نام</Label>
                <Input required={mode === "new"} minLength={2} value={newPerson.firstName} onChange={(e) => setNewPerson((f) => ({ ...f, firstName: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>نام خانوادگی</Label>
                <Input required={mode === "new"} minLength={2} value={newPerson.lastName} onChange={(e) => setNewPerson((f) => ({ ...f, lastName: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>کد ملی</Label>
                <Input dir="ltr" className="text-left" maxLength={10} value={newPerson.nationalId} onChange={(e) => setNewPerson((f) => ({ ...f, nationalId: e.target.value }))} />
              </div>
              <div className="space-y-1.5">
                <Label>موبایل</Label>
                <Input dir="ltr" className="text-left" placeholder="09xxxxxxxxx" value={newPerson.phone} onChange={(e) => setNewPerson((f) => ({ ...f, phone: e.target.value }))} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label>نشانی</Label>
                <Input value={newPerson.address} onChange={(e) => setNewPerson((f) => ({ ...f, address: e.target.value }))} />
              </div>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">پروفایل اجتماعی–اقتصادی</CardTitle>
          <CardDescription>
            فقط اطلاعات لازم برای فعالیت قانونی خیریه جمع می‌شود. فیلدهای سلامت و شرایط اجتماعی/اقتصادی «محدود» هستند و دیدن آن‌ها در سجل حسابرسی ثبت می‌شود.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>وضعیت اشتغال</Label>
            <Select value={profile.employmentStatus || "none"} onValueChange={(v) => setP("employmentStatus", v === "none" ? "" : v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">—</SelectItem>
                {EMPLOYMENT.map(([c, l]) => <SelectItem key={c} value={c}>{l}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>کارفرما / شغل</Label>
            <Input value={profile.employerName} onChange={(e) => setP("employerName", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>درآمد ماهانه (تومان)</Label>
            <Input dir="ltr" className="text-left" inputMode="numeric" value={profile.monthlyIncome} onChange={(e) => setP("monthlyIncome", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>هزینه ماهانه (تومان)</Label>
            <Input dir="ltr" className="text-left" inputMode="numeric" value={profile.monthlyExpense} onChange={(e) => setP("monthlyExpense", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>وضعیت مسکن</Label>
            <Select value={profile.housingStatus || "none"} onValueChange={(v) => setP("housingStatus", v === "none" ? "" : v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">—</SelectItem>
                {HOUSING.map(([c, l]) => <SelectItem key={c} value={c}>{l}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>مدرک تحصیلی</Label>
            <Select value={profile.educationLevel || "none"} onValueChange={(v) => setP("educationLevel", v === "none" ? "" : v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">—</SelectItem>
                {EDUCATION.map(([c, l]) => <SelectItem key={c} value={c}>{l}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>مهارت‌ها و توانایی‌ها</Label>
            <Input value={profile.skills} onChange={(e) => setP("skills", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>منابع حمایتی موجود (سایر ارگان‌ها)</Label>
            <Input value={profile.existingSupportSources} onChange={(e) => setP("existingSupportSources", e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>وضعیت سلامت (محدود)</Label>
            <Input value={profile.healthStatus} onChange={(e) => setP("healthStatus", e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>یادداشت سلامت (محدود)</Label>
            <Input value={profile.healthNotes} onChange={(e) => setP("healthNotes", e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>شرایط اجتماعی (محدود)</Label>
            <Input value={profile.socialCircumstances} onChange={(e) => setP("socialCircumstances", e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>شرایط اقتصادی (محدود)</Label>
            <Input value={profile.economicCircumstances} onChange={(e) => setP("economicCircumstances", e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>ارزیابی اولیه نیاز (محدود)</Label>
            <Input value={profile.needsSummary} onChange={(e) => setP("needsSummary", e.target.value)} />
          </div>
        </CardContent>
      </Card>

      <Button type="submit" disabled={pending || (mode === "existing" && !personId)}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
        ثبت همراه نور
      </Button>
    </form>
  );
}
