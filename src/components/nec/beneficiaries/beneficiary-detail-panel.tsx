"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch, ensureCsrf, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { StatusBadge } from "@/components/nec/shared/status-badge";
import { DocumentsPanel } from "@/components/nec/shared/documents-panel";
import { Loader2, Users, ClipboardList, GitBranch, History } from "lucide-react";
import { formatJalali } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Detail {
  id: string;
  beneficiaryCode: string;
  status: string;
  statusFa: string;
  intakeAt: string;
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
  version: number;
  sensitiveMasked: boolean;
  person: { id: string; firstName: string; lastName: string; phone: string | null; email: string | null; address: string | null; nationalId: string | null; verificationStatus: string; birthDate: string | null };
  household: { id: string; nameFa: string | null; members: Array<{ personId: string; name: string; relation: string; isHead: boolean }> } | null;
  statusHistory: Array<{ id: string; from: string; to: string; reason: string | null; at: string }>;
  documents: Array<{ id: string; kind: string; mimeType: string; sizeBytes: number; createdAt: string }>;
  cases: Array<{ id: string; caseNo: string; title: string; status: string; priority: string; categoryCode: string; openedAt: string }>;
  allowedTransitions: string[];
}

const STATUS_TARGET_FA: Record<string, string> = {
  registered: "ثبت‌شده", pending_verification: "در انتظار تأیید هویت", under_assessment: "در حال ارزیابی",
  approved: "تأییدشده", active: "فعال", suspended: "تعلیق موقت", closed: "بستن", rejected: "رد",
};
const REL_FA: Record<string, string> = {
  head: "سرپرست", spouse: "همسر", child: "فرزند", parent: "والد", guardian: "سرپرست قانونی", dependent: "متکی", sibling: "خواهر/برادر", other: "سایر",
};

export function BeneficiaryDetailPanel({ beneficiaryId, can }: {
  beneficiaryId: string;
  can: { update: boolean; approve: boolean; archive: boolean; uploadDoc: boolean; viewDoc: boolean };
}) {
  const [d, setD] = useState<Detail | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [transitionTarget, setTransitionTarget] = useState("");
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);

  const load = useCallback(() => {
    apiFetch<Detail>(`/api/v1/office/beneficiaries/${beneficiaryId}`)
      .then(setD)
      .catch(() => setD(null));
  }, [beneficiaryId]);
  useEffect(() => {
    load();
  }, [load]);

  async function act(fn: () => Promise<unknown>, okText: string) {
    setPending(true);
    setMsg(null);
    try {
      await ensureCsrf();
      await fn();
      setMsg({ kind: "ok", text: okText });
      load();
    } catch (err) {
      setMsg({ kind: "err", text: err instanceof ApiClientError ? err.userMessage : "خطای غیرمنتظره." });
    } finally {
      setPending(false);
    }
  }

  if (!d) {
    return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }

  const masked = d.sensitiveMasked;
  const F = ({ label, value }: { label: string; value: string | null }) => (
    <div className="flex items-start justify-between gap-3 border-b py-2 last:border-0">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className="text-left">{value ?? (masked ? "●●● محدود" : "—")}</span>
    </div>
  );

  return (
    <div className="space-y-6">
      {msg && (
        <Alert variant={msg.kind === "ok" ? "default" : "destructive"} className={msg.kind === "ok" ? "border-state-success/40" : ""}>
          <AlertDescription>{msg.text}</AlertDescription>
        </Alert>
      )}

      {/* Header + lifecycle */}
      <Card>
        <CardContent className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-lg font-extrabold">
                {d.person.firstName} {d.person.lastName}
                <span className="ms-2 text-sm font-normal text-muted-foreground ltr-iso">{d.beneficiaryCode}</span>
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <StatusBadge family="beneficiary" value={d.status} label={d.statusFa} />
                <Badge variant="outline" className="font-normal ltr-iso">{d.person.phone ?? "—"}</Badge>
                <Badge variant="outline" className="font-normal">
                  هویت: {d.person.verificationStatus === "verified" ? "تأییدشده" : "تأییدنشده"}
                </Badge>
                <Link href={`/office/people/${d.person.id}`} className="text-primary hover:underline">پرونده شخص →</Link>
              </div>
            </div>
            {/* Lifecycle transitions */}
            {d.allowedTransitions.length > 0 && (
              <div className="flex flex-wrap items-end gap-2">
                <div className="space-y-1">
                  <Label className="text-xs">تغییر وضعیت</Label>
                  <select
                    value={transitionTarget}
                    onChange={(e) => setTransitionTarget(e.target.value)}
                    className="h-9 rounded-xl border bg-card px-3 text-sm"
                  >
                    <option value="">انتخاب وضعیت…</option>
                    {d.allowedTransitions.map((t) => (
                      <option key={t} value={t}>{STATUS_TARGET_FA[t] ?? t}</option>
                    ))}
                  </select>
                </div>
                <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="دلیل تغییر…" className="w-48" maxLength={500} />
                <Button
                  size="sm"
                  disabled={!transitionTarget || pending}
                  onClick={() =>
                    act(
                      () => apiFetch(`/api/v1/office/beneficiaries/${d.id}/status`, { method: "POST", body: { toStatus: transitionTarget, reason: reason || undefined } }),
                      "وضعیت به‌روزرسانی شد.",
                    )
                  }
                >
                  اعمال
                </Button>
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Profile */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">پروفایل اجتماعی–اقتصادی</CardTitle>
            <CardDescription>
              {masked
                ? "فیلدهای محدود (سلامت، شرایط اجتماعی/اقتصادی) برای نقش شما پنهان است."
                : "شما مجوز مشاهده فیلدهای محدود را دارید؛ این دسترسی در سجل حسابرسی ثبت شده است."}
            </CardDescription>
          </CardHeader>
          <CardContent className="text-sm">
            <F label="اشتغال" value={d.employmentStatus} />
            <F label="کارفرما" value={d.employerName} />
            <F label="درآمد ماهانه" value={d.monthlyIncomeToman != null ? formatMoney(d.monthlyIncomeToman) : null} />
            <F label="هزینه ماهانه" value={d.monthlyExpenseToman != null ? formatMoney(d.monthlyExpenseToman) : null} />
            <F label="مسکن" value={d.housingStatus} />
            <F label="تحصیلات" value={d.educationLevel} />
            <F label="مهارت‌ها" value={d.skills} />
            <F label="منابع حمایتی دیگر" value={d.existingSupportSources} />
            <F label="وضعیت سلامت" value={d.healthStatus} />
            <F label="شرایط اجتماعی" value={d.socialCircumstances} />
            <F label="شرایط اقتصادی" value={d.economicCircumstances} />
            <F label="ارزیابی نیاز" value={d.needsSummary} />
            <Button asChild variant="outline" size="sm" className="mt-3">
              <Link href={`/office/beneficiaries/${d.id}/edit`}>ویرایش پروفایل</Link>
            </Button>
          </CardContent>
        </Card>

        {/* Household */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><Users className="h-4 w-4 text-primary" /> خانوار</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 text-sm">
            {!d.household && (
              <p className="text-muted-foreground">
                هنوز خانواری متصل نشده — از <Link href="/office/households" className="text-primary hover:underline">خانوارها</Link> یک خانوار بسازید و این شخص را عضو کنید.
              </p>
            )}
            {d.household && (
              <>
                <p className="font-bold">
                  <Link href={`/office/households/${d.household.id}`} className="text-primary hover:underline">
                    {d.household.nameFa ?? d.household.id}
                  </Link>
                </p>
                {d.household.members.map((m) => (
                  <div key={m.personId} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-1.5 text-xs">
                    <Link href={`/office/people/${m.personId}`} className="hover:underline">{m.name}</Link>
                    <span>{REL_FA[m.relation] ?? m.relation}{m.isHead ? " · سرپرست" : ""}</span>
                  </div>
                ))}
              </>
            )}
          </CardContent>
        </Card>

        {/* Status history */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><History className="h-4 w-4 text-primary" /> سجل وضعیت</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1 text-xs">
            {d.statusHistory.length === 0 && <p className="text-muted-foreground">سجلی نیست.</p>}
            {d.statusHistory.map((h) => (
              <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-1.5">
                <span>{STATUS_TARGET_FA[h.to] ?? h.to}{h.from ? ` (از: ${STATUS_TARGET_FA[h.from] ?? h.from})` : ""}</span>
                {h.reason && <span className="text-muted-foreground">{h.reason}</span>}
                <span className="text-muted-foreground">{formatJalali(h.at, { withTime: true })}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Cases */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><ClipboardList className="h-4 w-4 text-primary" /> پرونده‌های حمایتی</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5 text-sm">
            {d.cases.length === 0 && <p className="text-muted-foreground">پرونده‌ای ثبت نشده — <Link className="text-primary hover:underline" href={`/office/cases/new?beneficiaryId=${d.id}`}>ثبت پرونده جدید</Link></p>}
            {d.cases.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs">
                <Link href={`/office/cases/${c.id}`} className="font-bold text-primary hover:underline ltr-iso">{c.caseNo}</Link>
                <span>{c.title}</span>
                <StatusBadge family="case" value={c.status} />
                <StatusBadge family="priority" value={c.priority} />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <DocumentsPanel
        basePath={`/api/v1/office/beneficiaries/${d.id}`}
        docs={d.documents}
        canUpload={can.uploadDoc}
        onUploaded={() => load()}
      />
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <GitBranch className="h-3.5 w-3.5" /> نسخه پروفایل: {d.version} — ویرایش‌ها با قفل خوش‌بینانه و ثبت حسابرسی محافظت می‌شود.
      </p>
    </div>
  );
}
