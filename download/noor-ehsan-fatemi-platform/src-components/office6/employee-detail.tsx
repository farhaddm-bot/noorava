"use client";

/**
 * Employee detail (STAGE 6 §2) — profile, skills, trainings, append-only
 * employment history and access roles. Salary masked without permission.
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";
import { formatMoney } from "@/lib/money";
import { formatJalali } from "@/lib/jalali";

interface Detail {
  id: string;
  user: { displayNameFa: string; email: string | null; status: string };
  person: { firstName: string; lastName: string; phone?: string | null };
  position?: { titleFa: string; level: string } | null;
  department?: { nameFa: string } | null;
  location?: { nameFa: string } | null;
  manager?: { user: { displayNameFa: string } } | null;
  reports: Array<{ id: string; user: { displayNameFa: string } }>;
  employmentType: string; status: string; hiredAt: string | null;
  contractKind: string | null; contractStart: string | null; contractEnd: string | null;
  salaryToman: number | null; salaryMasked: boolean;
  skills: Array<{ id: string; skill: string; level: string }>;
  history: Array<{ id: string; kind: string; fromValue: string | null; toValue: string | null; note: string | null; effectiveAt: string }>;
  trainings: Array<{ id: string; training: { code: string; titleFa: string; status: string }; status: string }>;
  userRoles: Array<{ code: string; nameFa: string }>;
}

const TYPE_FA: Record<string, string> = { full_time: "تمام‌وقت", part_time: "نیمه‌وقت", contract: "قراردادی", volunteer: "داوطلب" };
const STATUS_FA: Record<string, string> = { probation: "آزمایشی", active: "شاغل", on_leave: "مرخصی", suspended: "تعلیق", terminated: "خاتمه‌یافته", resigned: "استعفا" };
const LEVEL_FA: Record<string, string> = { basic: "پایه", intermediate: "متوسط", advanced: "پیشرفته", expert: "متخصص" };
const KIND_FA: Record<string, string> = { hired: "استخدام", promotion: "ارتقاء", transfer: "جابجایی", department_change: "تغییر واحد", status_change: "تغییر وضعیت", salary_change: "تغییر حقوق", contract: "قرارداد", termination: "خاتمه" };

export function EmployeeDetailView({ id, canManageSkills, canManageHistory }: { id: string; canManageSkills: boolean; canManageHistory: boolean }) {
  const [d, setD] = useState<Detail | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [skillForm, setSkillForm] = useState({ skill: "", level: "basic" });
  const [histForm, setHistForm] = useState({ kind: "promotion", toValue: "", note: "" });

  const load = useCallback(() => {
    apiFetch<Detail>(`/api/v1/office/hr/employees/${id}`).then((x) => setD(x ?? null)).catch(() => setD(null));
  }, [id]);
  useEffect(load, [load]);

  const act = async (path: string, body: unknown, method: "POST" | "PATCH" | "DELETE" = "POST", okMsg = "انجام شد.") => {
    setBusy(true); setMsg("");
    try {
      await apiFetch(path, { method, body });
      setMsg(okMsg); load();
    } catch (e) {
      setMsg(e instanceof ApiClientError ? e.userMessage : "خطا");
    } finally { setBusy(false); }
  };

  if (!d) return <Loader2 className="h-5 w-5 animate-spin" />;

  return (
    <div className="space-y-4">
      {msg && <p className="rounded-lg bg-muted px-3 py-2 text-xs">{msg}</p>}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle className="text-sm">پروندهٔ پرسنلی — {d.user.displayNameFa}</CardTitle></CardHeader>
          <CardContent className="text-xs">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 md:grid-cols-3">
              <div><dt className="text-muted-foreground">پست سازمانی</dt><dd className="font-bold">{d.position?.titleFa ?? "—"}</dd></div>
              <div><dt className="text-muted-foreground">واحد</dt><dd className="font-bold">{d.department?.nameFa ?? "—"}</dd></div>
              <div><dt className="text-muted-foreground">موقعیت</dt><dd className="font-bold">{d.location?.nameFa ?? "—"}</dd></div>
              <div><dt className="text-muted-foreground">نوع اشتغال</dt><dd className="font-bold">{TYPE_FA[d.employmentType] ?? d.employmentType}</dd></div>
              <div><dt className="text-muted-foreground">وضعیت</dt><dd className="font-bold"><Badge variant={d.status === "active" ? "default" : "secondary"}>{STATUS_FA[d.status] ?? d.status}</Badge></dd></div>
              <div><dt className="text-muted-foreground">تاریخ استخدام</dt><dd className="font-bold">{d.hiredAt ? formatJalali(d.hiredAt) : "—"}</dd></div>
              <div><dt className="text-muted-foreground">نوع قرارداد</dt><dd className="font-bold">{d.contractKind ?? "—"}</dd></div>
              <div><dt className="text-muted-foreground">مدیر</dt><dd className="font-bold">{d.manager?.user.displayNameFa ?? "—"}</dd></div>
              <div>
                <dt className="text-muted-foreground">حقوق پایه (P3)</dt>
                <dd className="font-bold">
                  {d.salaryMasked ? <span className="text-muted-foreground">•••••• (بدون مجوز مشاهده)</span> : d.salaryToman != null ? <span className="ltr-iso">{formatMoney(d.salaryToman)}</span> : "—"}
                </dd>
              </div>
            </dl>
            <div className="mt-3">
              <p className="text-muted-foreground">نقش‌های سیستمی:</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {d.userRoles.map((r) => <Badge key={r.code} variant="outline">{r.nameFa}</Badge>)}
              </div>
            </div>
            {d.reports.length > 0 && (
              <div className="mt-3">
                <p className="text-muted-foreground">زیرمجموعه:</p>
                <p>{d.reports.map((r) => r.user.displayNameFa).join("، ")}</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-sm">مهارت‌ها</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-xs">
            {d.skills.map((s) => (
              <div key={s.id} className="flex items-center justify-between rounded-lg bg-muted/40 px-2 py-1.5">
                <span className="font-bold">{s.skill}</span>
                <span className="text-muted-foreground">{LEVEL_FA[s.level] ?? s.level}</span>
              </div>
            ))}
            {d.skills.length === 0 && <p className="text-muted-foreground">مهارتی ثبت نشده است.</p>}
            {canManageSkills && (
              <div className="flex gap-1 pt-2">
                <Input placeholder="مهارت" value={skillForm.skill} onChange={(e) => setSkillForm({ ...skillForm, skill: e.target.value })} />
                <select className="rounded-md border bg-background px-1 text-xs" value={skillForm.level} onChange={(e) => setSkillForm({ ...skillForm, level: e.target.value })}>
                  {Object.entries(LEVEL_FA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <Button size="sm" disabled={busy || !skillForm.skill} onClick={() => act(`/api/v1/office/hr/employees/${d.id}/skills`, skillForm)}>+</Button>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-sm">سابقهٔ اشتغال (فقط الحاقی)</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-xs">
            {d.history.map((h) => (
              <div key={h.id} className="rounded-lg border px-3 py-2">
                <p className="font-bold">{KIND_FA[h.kind] ?? h.kind} {h.toValue && <span className="text-muted-foreground">→ {h.toValue}</span>}</p>
                <p className="text-muted-foreground">{formatJalali(h.effectiveAt)} {h.note ? `· ${h.note}` : ""}</p>
              </div>
            ))}
            {d.history.length === 0 && <p className="text-muted-foreground">سابقه‌ای ثبت نشده است.</p>}
            {canManageHistory && (
              <div className="flex flex-wrap gap-1 pt-2">
                <select className="rounded-md border bg-background px-1 text-xs" value={histForm.kind} onChange={(e) => setHistForm({ ...histForm, kind: e.target.value })}>
                  {["promotion", "transfer", "status_change", "contract", "termination"].map((k) => <option key={k} value={k}>{KIND_FA[k]}</option>)}
                </select>
                <Input placeholder="مقدار جدید" value={histForm.toValue} onChange={(e) => setHistForm({ ...histForm, toValue: e.target.value })} className="max-w-40" />
                <Button size="sm" disabled={busy} onClick={() => act(`/api/v1/office/hr/employees/${d.id}/history`, histForm)}>ثبت رویداد</Button>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle className="text-sm">آموزش‌ها</CardTitle></CardHeader>
          <CardContent className="space-y-2 text-xs">
            {d.trainings.map((t) => (
              <div key={t.id} className="flex items-center justify-between rounded-lg border px-3 py-2">
                <span className="font-bold">{t.training.titleFa} <span className="ltr-iso text-muted-foreground">({t.training.code})</span></span>
                <Badge variant="outline">{t.status}</Badge>
              </div>
            ))}
            {d.trainings.length === 0 && <p className="text-muted-foreground">آموزشی ثبت نشده است.</p>}
            <p className="text-[10px] text-muted-foreground">ثبت‌نام و وضعیت دوره‌ها از بخش آموزش‌های منابع انسانی مدیریت می‌شود.</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
