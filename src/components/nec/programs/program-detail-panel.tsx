"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { StatusBadge } from "@/components/nec/shared/status-badge";
import { Loader2 } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Enrollment {
  id: string; enrollmentNo: string; status: string; progressPercent: number;
  employmentOutcome: string | null; certificateNo: string | null;
  beneficiary: { id: string; beneficiaryCode: string; person: { firstName: string; lastName: string } };
  _count: { attendance: number; assessments: number; skills: number };
}
interface Program {
  program: {
    id: string; programNo: string; titleFa: string; descriptionFa: string; category: string;
    objectives: string | null; targetAudience: string | null; eligibilityCriteria: string | null;
    startDate: string; endDate: string; capacity: number; budgetToman: number; status: string;
    trainers: Array<{ id: string; nameFa: string; fieldFa: string | null }>;
  };
  stats: { enrolled: number; completed: number; employed: number; capacityFillPct: number };
}

const OUTCOME_FA: Record<string, string> = { none: "—", referred: "معرفی‌شده", interviewed: "مصاحبه", employed: "شاغل", self_employed: "خوداشتغال" };
const CATEGORY_FA: Record<string, string> = {
  vocational_training: "آموزش حرفه‌ای", handicrafts: "صنایع دستی", home_production: "تولید خانگی",
  employment: "اشتغال", entrepreneurship: "کارآفرینی", equipment_support: "حمایت تجهیزی", business_development: "توسعه کسب‌وکار",
};

export function ProgramDetailPanel({ programId, perms }: { programId: string; perms: { manage: boolean; enroll: boolean; outcome: boolean; certificate: boolean } }) {
  const [data, setData] = useState<Program | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [beneficiaryId, setBeneficiaryId] = useState("");
  const [candidates, setCandidates] = useState<Array<{ id: string; beneficiaryCode: string; name: string }>>([]);

  const load = useCallback(() => {
    fetch(`/api/v1/office/programs/${programId}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setData(j?.data ?? null))
      .catch(() => setData(null));
  }, [programId]);
  useEffect(load, [load]);

  const searchBeneficiaries = async (q: string) => {
    if (q.length < 2) return setCandidates([]);
    try {
      const res = await apiFetch<Array<{ id: string; beneficiaryCode: string; firstName: string; lastName: string }>>(`/api/v1/office/beneficiaries?q=${encodeURIComponent(q)}&pageSize=10`);
      setCandidates(res.map((b) => ({ id: b.id, beneficiaryCode: b.beneficiaryCode, name: `${b.firstName} ${b.lastName}` })));
    } catch { setCandidates([]); }
  };

  const enroll = async () => {
    setBusy("enroll"); setMsg("");
    try {
      await apiFetch(`/api/v1/office/programs/${programId}/enrollments`, { method: "POST", body: { programId, beneficiaryId } });
      setEnrollOpen(false); setBeneficiaryId(""); setCandidates([]);
      load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا در ثبت‌نام"); }
    finally { setBusy(""); }
  };

  const act = async (fn: () => Promise<unknown>) => {
    setBusy("act"); setMsg("");
    try { await fn(); load(); }
    catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(""); }
  };

  if (!data) return <Card><CardContent className="p-8 text-center text-muted-foreground">در حال بارگذاری…</CardContent></Card>;
  const { program, stats } = data;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-extrabold">{program.titleFa}</h1>
            <StatusBadge family="program" value={program.status} />
          </div>
          <p className="text-sm text-muted-foreground ltr-iso">{program.programNo} · {CATEGORY_FA[program.category] ?? program.category}</p>
        </div>
        {perms.manage && (
          <Select value="" onValueChange={(to) => act(() => apiFetch(`/api/v1/office/programs/${programId}/actions`, { method: "POST", body: { to } }))}>
            <SelectTrigger className="w-44"><SelectValue placeholder="تغییر وضعیت…" /></SelectTrigger>
            <SelectContent>
              {["active", "paused", "completed", "cancelled", "archived"].map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">شرکت‌کنندگان</p><p className="text-xl font-extrabold">{toFaDigits(stats.enrolled)} / {toFaDigits(program.capacity)}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">تکمیل‌کرده</p><p className="text-xl font-extrabold">{toFaDigits(stats.completed)}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">مشتغل‌شده</p><p className="text-xl font-extrabold">{toFaDigits(stats.employed)}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">بودجه</p><p className="text-lg font-extrabold">{formatMoney(program.budgetToman)}</p></CardContent></Card>
      </div>

      {msg && <p className="text-destructive text-sm">{msg}</p>}

      <Tabs defaultValue="participants">
        <TabsList>
          <TabsTrigger value="participants">شرکت‌کنندگان</TabsTrigger>
          <TabsTrigger value="info">مشخصات</TabsTrigger>
          <TabsTrigger value="trainers">مربیان</TabsTrigger>
        </TabsList>

        <TabsContent value="participants" className="space-y-3">
          <div className="flex justify-end">
            {perms.enroll && (
              <Dialog open={enrollOpen} onOpenChange={setEnrollOpen}>
                <DialogTrigger asChild><Button size="sm">ثبت‌نام همراه نور</Button></DialogTrigger>
                <DialogContent>
                  <DialogHeader><DialogTitle>ثبت‌نام شرکت‌کننده</DialogTitle></DialogHeader>
                  <div className="space-y-3 text-sm">
                    <Input placeholder="جستجوی همراه نور (نام یا کد)…" onChange={(e) => searchBeneficiaries(e.target.value)} />
                    <div className="max-h-48 space-y-1 overflow-y-auto">
                      {candidates.map((c) => (
                        <button key={c.id} onClick={() => setBeneficiaryId(c.id)} className={`flex w-full items-center justify-between rounded-lg border p-2 text-start ${beneficiaryId === c.id ? "border-primary bg-primary/5" : ""}`}>
                          <span>{c.name}</span><span className="ltr-iso text-xs text-muted-foreground">{c.beneficiaryCode}</span>
                        </button>
                      ))}
                    </div>
                    {msg && <p className="text-destructive text-xs">{msg}</p>}
                    <Button className="w-full" disabled={!beneficiaryId || busy === "enroll"} onClick={enroll}>
                      {busy === "enroll" ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : null} ثبت‌نام
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            )}
          </div>
          <Card><CardContent className="p-0">
            <table className="w-full text-[13px]">
              <thead><tr className="border-b bg-muted/40 text-muted-foreground">
                <th className="p-3 text-start">کد</th><th className="p-3 text-start">همراه نور</th>
                <th className="p-3 text-start">وضعیت</th><th className="p-3 text-start">پیشرفت</th>
                <th className="p-3 text-start">نتیجه اشتغال</th><th className="p-3 text-start">گواهی</th>
                <th className="p-3 text-start">اقدامات</th>
              </tr></thead>
              <tbody>
                {(program as unknown as { enrollments: Enrollment[] }).enrollments?.map((e) => (
                  <tr key={e.id} className="border-b last:border-0">
                    <td className="p-3 ltr-iso text-xs">{e.enrollmentNo}</td>
                    <td className="p-3"><Link className="text-primary hover:underline" href={`/office/beneficiaries/${e.beneficiary.id}`}>{e.beneficiary.person.firstName} {e.beneficiary.person.lastName}</Link></td>
                    <td className="p-3"><StatusBadge family="enrollment" value={e.status} /></td>
                    <td className="p-3">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-16 rounded bg-muted"><div className="h-1.5 rounded bg-primary" style={{ width: `${e.progressPercent}%` }} /></div>
                        <span className="text-xs">{toFaDigits(e.progressPercent)}٪</span>
                      </div>
                    </td>
                    <td className="p-3 text-xs">{OUTCOME_FA[e.employmentOutcome ?? "none"]}</td>
                    <td className="p-3 text-xs ltr-iso">{e.certificateNo ?? "—"}</td>
                    <td className="p-3 space-x-1 rtl:space-x-reverse">
                      {perms.outcome && e.status !== "completed" && (
                        <Button size="sm" variant="outline" disabled={busy === "act"} onClick={() => act(() => apiFetch(`/api/v1/office/enrollments/${e.id}`, { method: "PATCH", body: { status: "completed", progressPercent: 100 } }))}>تکمیل</Button>
                      )}
                      {perms.certificate && e.status === "completed" && !e.certificateNo && (
                        <Button size="sm" variant="outline" disabled={busy === "act"} onClick={() => act(() => apiFetch(`/api/v1/office/enrollments/${e.id}/certificate`, { method: "POST" }))}>صدور گواهی</Button>
                      )}
                    </td>
                  </tr>
                ))}
                {(program as unknown as { enrollments: Enrollment[] }).enrollments?.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-muted-foreground">هنوز شرکت‌کننده‌ای ثبت‌نام نشده است.</td></tr>}
              </tbody>
            </table>
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="info">
          <Card><CardContent className="space-y-3 p-5 text-sm">
            <p className="leading-relaxed">{program.descriptionFa}</p>
            {program.objectives && <p><span className="font-bold">اهداف: </span>{program.objectives}</p>}
            {program.targetAudience && <p><span className="font-bold">مخاطب هدف: </span>{program.targetAudience}</p>}
            {program.eligibilityCriteria && <p><span className="font-bold">شرایط پذیرش: </span>{program.eligibilityCriteria}</p>}
            <p className="text-xs text-muted-foreground">{formatJalali(program.startDate)} تا {formatJalali(program.endDate)}</p>
          </CardContent></Card>
        </TabsContent>

        <TabsContent value="trainers">
          <Card><CardContent className="space-y-2 p-5 text-sm">
            {program.trainers.map((t) => (
              <div key={t.id} className="flex items-center gap-2">
                <Badge variant="outline">{t.nameFa}</Badge>
                {t.fieldFa && <span className="text-muted-foreground text-xs">{t.fieldFa}</span>}
              </div>
            ))}
            {program.trainers.length === 0 && <p className="text-muted-foreground">مربی‌ای ثبت نشده است.</p>}
          </CardContent></Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
