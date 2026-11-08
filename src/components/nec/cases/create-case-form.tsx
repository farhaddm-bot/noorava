"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { apiFetch, ensureCsrf, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Loader2, Save } from "lucide-react";

const CATEGORIES = [["medical", "درمان و سلامت"], ["housing", "مسکن"], ["education", "آموزش"], ["livelihood", "امرار معاش"], ["essential", "نیازهای ضروری زندگی"], ["employment", "اشتغال"], ["equipment", "تجهیزات"], ["emergency", "اضطراری"], ["other", "سایر"]] as const;
const PRIORITIES = [["low", "کم"], ["medium", "متوسط"], ["high", "زیاد"], ["urgent", "فوری"]] as const;

interface BeneficiaryOption { id: string; beneficiaryCode: string; name: string; phone: string | null }
interface WorkerOption { userId: string; nameFa: string; departmentNameFa: string | null }

export function CreateCaseForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [bQuery, setBQuery] = useState("");
  const [bOptions, setBOptions] = useState<BeneficiaryOption[]>([]);
  const [beneficiaryId, setBeneficiaryId] = useState(params.get("beneficiaryId") ?? "");
  const [workers, setWorkers] = useState<WorkerOption[]>([]);
  const [form, setForm] = useState({ categoryCode: "medical", title: "", description: "", priority: "medium", requestedAmount: "", estimatedCost: "", workerId: "", campaignNote: "" });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Social workers for assignment (active staff list via users API)
    apiFetch<Array<{ id: string; displayNameFa: string; departmentNameFa: string | null; roles: Array<{ code: string }> }>>("/api/v1/office/users?pageSize=100")
      .then((rows) =>
        setWorkers(
          rows
            .filter((u) => u.roles.some((r) => ["SOCIAL_WORKER", "SOCIAL_WORK_MANAGER"].includes(r.code)))
            .map((u) => ({ userId: u.id, nameFa: u.displayNameFa, departmentNameFa: u.departmentNameFa })),
        ),
      )
      .catch(() => undefined);
  }, []);

  async function searchBeneficiaries() {
    if (bQuery.trim().length < 2) {
      setBOptions([]);
      return;
    }
    const rows = await apiFetch<BeneficiaryOption[]>(`/api/v1/office/beneficiaries?q=${encodeURIComponent(bQuery.trim())}&pageSize=10`);
    setBOptions(rows);
  }

  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      await ensureCsrf();
      const result = await apiFetch<{ caseId: string; caseNo: string }>("/api/v1/office/cases", {
        method: "POST",
        body: {
          beneficiaryId,
          categoryCode: form.categoryCode,
          title: form.title,
          description: form.description,
          priority: form.priority,
          requestedAmountToman: form.requestedAmount ? Number(form.requestedAmount.replace(/[^\d]/g, "")) : undefined,
          estimatedCostToman: form.estimatedCost ? Number(form.estimatedCost.replace(/[^\d]/g, "")) : undefined,
          assignedSocialWorkerId: form.workerId || undefined,
        },
      });
      router.push(`/office/cases/${result.caseId}`);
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
          <CardTitle className="text-base">همراه نور</CardTitle>
          <CardDescription>پرونده برای یک همراه نور ثبت می‌شود؛ یک همراه می‌تواند چند پرونده داشته باشد.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {beneficiaryId && bOptions.length === 0 && (
            <p className="rounded-lg bg-secondary px-3 py-2 text-xs text-secondary-foreground ltr-iso">
              همراه نور از پیش انتخاب شده: {beneficiaryId}
            </p>
          )}
          <div className="flex gap-2">
            <Input placeholder="جستجوی نام یا کد ملی…" value={bQuery} onChange={(e) => setBQuery(e.target.value)} />
            <Button type="button" variant="outline" onClick={() => searchBeneficiaries().catch(() => undefined)}>جستجو</Button>
          </div>
          {bOptions.length > 0 && (
            <div className="max-h-48 space-y-1.5 overflow-y-auto rounded-xl border p-2">
              {bOptions.map((b) => (
                <label key={b.id} className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-sm ${beneficiaryId === b.id ? "border-primary bg-secondary" : "hover:bg-muted/40"}`}>
                  <span className="flex items-center gap-2">
                    <input type="radio" name="beneficiary" checked={beneficiaryId === b.id} onChange={() => setBeneficiaryId(b.id)} />
                    {b.name}
                  </span>
                  <span className="text-xs text-muted-foreground ltr-iso">{b.beneficiaryCode}</span>
                </label>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">مشخصات پرونده</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>دسته</Label>
            <Select value={form.categoryCode} onValueChange={(v) => set("categoryCode", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {CATEGORIES.map(([c, l]) => <SelectItem key={c} value={c}>{l}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>اولویت</Label>
            <Select value={form.priority} onValueChange={(v) => set("priority", v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {PRIORITIES.map(([c, l]) => <SelectItem key={c} value={c}>{l}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>عنوان</Label>
            <Input required minLength={3} maxLength={200} value={form.title} onChange={(e) => set("title", e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>شرح نیاز</Label>
            <Textarea required minLength={5} maxLength={5000} rows={4} value={form.description} onChange={(e) => set("description", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>مبلغ درخواستی (تومان)</Label>
            <Input dir="ltr" className="text-left" inputMode="numeric" value={form.requestedAmount} onChange={(e) => set("requestedAmount", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>برآورد هزینه (تومان)</Label>
            <Input dir="ltr" className="text-left" inputMode="numeric" value={form.estimatedCost} onChange={(e) => set("estimatedCost", e.target.value)} />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>مددکار مسئول (اختیاری)</Label>
            <Select value={form.workerId || "none"} onValueChange={(v) => set("workerId", v === "none" ? "" : v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="none">بدون انتساب در این مرحله</SelectItem>
                {workers.map((w) => (
                  <SelectItem key={w.userId} value={w.userId}>{w.nameFa}{w.departmentNameFa ? ` — ${w.departmentNameFa}` : ""}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      <Button type="submit" disabled={pending || !beneficiaryId}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
        ثبت پرونده
      </Button>
    </form>
  );
}
