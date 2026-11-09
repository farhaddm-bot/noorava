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
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { StatusBadge } from "@/components/nec/shared/status-badge";
import { DocumentsPanel } from "@/components/nec/shared/documents-panel";
import { Loader2, ClipboardList, GitBranch, History, NotebookPen, Siren, UserCheck, Wallet, ShieldCheck, Clock } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface CaseDetail {
  id: string;
  caseNo: string;
  title: string;
  description: string;
  categoryCode: string;
  priority: string;
  priorityFa: string;
  status: string;
  statusFa: string;
  requestedAmountToman: number | null;
  estimatedCostToman: number | null;
  approvedAmountToman: number | null;
  collectedAmountToman: number;
  paidAmountToman: number;
  remainingAmountToman: number;
  closureReason: string | null;
  openedAt: string;
  closedAt: string | null;
  version: number;
  beneficiary: { id: string; beneficiaryCode: string; name: string; personId: string; phone: string | null; nationalId: string | null };
  statusHistory: Array<{ id: string; from: string; to: string; reason: string | null; actorId: string | null; at: string }>;
  assignments: Array<{ id: string; socialWorkerId: string; isPrimary: boolean; assignedAt: string }>;
  assessments: Array<{ id: string; kind: string; assessorId: string; assessedAt: string; needsSummary: string | null; recommendation: string | null; result: string | null; sensitiveMasked: boolean }>;
  approvals: Array<{ id: string; level: string; approverId: string; decision: string; note: string | null; decidedAt: string }>;
  tasks: Array<{ id: string; title: string; kind: string; dueAt: string; assignedToId: string | null; status: string; doneAt: string | null; overdue: boolean }>;
  documents: Array<{ id: string; kind: string; mimeType: string; sizeBytes: number; createdAt: string }>;
  assistance: Array<{ id: string; kind: string; description: string | null; amountToman: number | null; status: string; proposedById: string | null; disbursedAt: string | null }>;
  interactions: Array<{ id: string; kind: string; summary: string; occurredAt: string; actorId: string | null }>;
  allowedTransitions: string[];
  approvalThresholdToman: number;
  timeline: Array<{ at: string; kind: string; titleFa: string; detail?: string | null }>;
}

const STATUS_TARGET_FA: Record<string, string> = {
  registered: "ثبت‌شده", initial_review: "بررسی اولیه", social_assessment: "ارزیابی اجتماعی",
  document_verification: "بررسی مدارک", financial_evaluation: "ارزیابی مالی",
  awaiting_approval: "در انتظار تأیید", approved: "تأییدشده", funding: "تأمین اعتبار",
  in_delivery: "در حال پرداخت", follow_up: "پیگیری", suspended: "تعلیق",
  returned: "بازگشت", closed: "بستن", rejected: "رد",
};
const KIND_FA: Record<string, string> = { social: "اجتماعی", document: "مدارک", financial: "مالی" };
const ASSIST_KIND_FA: Record<string, string> = { cash: "نقدی", goods: "کالا", service: "خدمت" };
const ASSIST_STATUS_FA: Record<string, string> = { proposed: "پیشنهادشده", approved: "تأییدشده", disbursed: "پرداخت‌شده", reversed: "برگشتی" };

export function CaseDetailPanel({ caseId, can }: {
  caseId: string;
  can: { update: boolean; assign: boolean; approve: boolean; close: boolean; assess: boolean; propose: boolean; assistanceApprove: boolean; uploadDoc: boolean; viewDoc: boolean };
}) {
  const [d, setD] = useState<CaseDetail | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [pending, setPending] = useState(false);

  const load = useCallback(() => {
    apiFetch<CaseDetail>(`/api/v1/office/cases/${caseId}`)
      .then(setD)
      .catch(() => setD(null));
  }, [caseId]);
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

  return (
    <div className="space-y-6">
      {msg && (
        <Alert variant={msg.kind === "ok" ? "default" : "destructive"} className={msg.kind === "ok" ? "border-state-success/40" : ""}>
          <AlertDescription>{msg.text}</AlertDescription>
        </Alert>
      )}

      {/* Header */}
      <Card>
        <CardContent className="p-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-lg font-extrabold">
                <span className="ltr-iso">{d.caseNo}</span> — {d.title}
              </h1>
              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <StatusBadge family="case" value={d.status} label={d.statusFa} />
                <StatusBadge family="priority" value={d.priority} label={d.priorityFa} />
                <Link href={`/office/beneficiaries/${d.beneficiary.id}`} className="text-primary hover:underline">
                  {d.beneficiary.name} · {d.beneficiary.beneficiaryCode} →
                </Link>
                <span className="text-muted-foreground">افتتاح: {formatJalali(d.openedAt, { withTime: true })}</span>
                {d.closedAt && <span className="text-muted-foreground">بستن: {formatJalali(d.closedAt)}</span>}
              </div>
              <p className="mt-2 max-w-3xl text-sm text-muted-foreground">{d.description}</p>
              {d.closureReason && <p className="mt-1 text-xs text-destructive">دلیل بستن: {d.closureReason}</p>}
            </div>
            {can.update && d.priority !== "urgent" && !["closed", "rejected"].includes(d.status) && (
              <Button variant="outline" size="sm" className="text-state-danger" disabled={pending}
                onClick={() => act(() => apiFetch(`/api/v1/office/cases/${d.id}/escalate`, { method: "POST" }), "پرونده فوری شد و مدیران مطلع شدند.")}>
                <Siren className="h-4 w-4" /> ارجاع فوری
              </Button>
            )}
          </div>
          {/* Amounts */}
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
            <Amount label="درخواستی" value={d.requestedAmountToman} />
            <Amount label="برآورد" value={d.estimatedCostToman} />
            <Amount label="مصوب" value={d.approvedAmountToman} />
            <Amount label="پرداخت‌شده" value={d.paidAmountToman} plain />
            <Amount label="باقی‌مانده" value={d.remainingAmountToman} plain />
          </div>
          {d.estimatedCostToman != null && d.estimatedCostToman >= d.approvalThresholdToman && (
            <p className="mt-2 rounded-lg bg-brand-accent/10 px-3 py-1.5 text-xs text-brand-accent">
              مبلغ این پرونده بالای آستانه تأیید (حدود {formatMoney(d.approvalThresholdToman)}) است — تأیید مدیرعامل (سطح ۲) الزامی است.
            </p>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Workflow actions */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><GitBranch className="h-4 w-4 text-primary" /> گردش‌کار</CardTitle>
            <CardDescription>گذارهای مجاز برای وضعیت فعلی — هر گذار با دلیل و در سجل حسابرسی ثبت می‌شود.</CardDescription>
          </CardHeader>
          <CardContent>
            <WorkflowPanel d={d} can={can} pending={pending} act={act} />
          </CardContent>
        </Card>

        {/* Assignments */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><UserCheck className="h-4 w-4 text-primary" /> مددکاران مسئول</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {d.assignments.length === 0 && <p className="text-sm text-muted-foreground">هنوز مددکاری منتسب نشده است.</p>}
            {d.assignments.map((a) => (
              <div key={a.id} className="flex items-center justify-between rounded-xl border px-3 py-2 text-sm">
                <span>
                  <Badge variant="secondary" className="font-normal ltr-iso">{a.socialWorkerId.slice(0, 10)}…</Badge>
                  {a.isPrimary && <Badge className="ms-1.5 bg-primary/10 text-primary font-normal">مسئول اصلی</Badge>}
                </span>
                <span className="text-xs text-muted-foreground">{formatJalali(a.assignedAt)}</span>
                {can.assign && (
                  <Button size="sm" variant="ghost" className="h-7 text-destructive" disabled={pending}
                    onClick={() => act(() => apiFetch(`/api/v1/office/cases/${d.id}/assignments`, { method: "DELETE", body: { assignmentId: a.id } }), "انتساب لغو شد.")}>
                    لغو
                  </Button>
                )}
              </div>
            ))}
            {can.assign && <AssignWorkerPanel caseId={d.id} onDone={() => act(Promise.resolve(), "")} reload={load} pending={pending} />}
          </CardContent>
        </Card>

        {/* Assessments */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">ارزیابی‌ها (اجتماعی / مدارک / مالی)</CardTitle>
            <CardDescription>
              {d.assessments.some((a) => a.sensitiveMasked)
                ? "خلاصه نیاز ارزیابی‌ها برای نقش شما پنهان است (محدود)."
                : "محتوای ارزیابی‌ها محرمانه است و مشاهده آن ثبت می‌شود."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {d.assessments.length === 0 && <p className="text-sm text-muted-foreground">ارزیابی‌ای ثبت نشده است.</p>}
            {d.assessments.map((a) => (
              <div key={a.id} className="rounded-xl border px-3 py-2 text-xs">
                <div className="flex items-center justify-between">
                  <Badge variant="secondary" className="font-normal">{KIND_FA[a.kind] ?? a.kind}</Badge>
                  {a.result && <Badge variant="outline" className="font-normal">{a.result === "pass" ? "مثبت" : a.result === "fail" ? "منفی" : "نامشخص"}</Badge>}
                  <span className="text-muted-foreground">{formatJalali(a.assessedAt, { withTime: true })}</span>
                </div>
                {a.needsSummary && <p className="mt-1">خلاصه نیاز: {a.needsSummary}</p>}
                {a.recommendation && <p className="mt-0.5">توصیه: {a.recommendation}</p>}
              </div>
            ))}
            {can.assess && !["closed", "rejected"].includes(d.status) && <AssessmentForm caseId={d.id} onDone={() => load()} />}
          </CardContent>
        </Card>

        {/* Approvals */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="h-4 w-4 text-primary" /> مصوبات</CardTitle>
            <CardDescription>تفکیک وظایف: ایجادکننده پرونده نمی‌تواند آن را تأیید کند؛ مبالغ بالا نیازمند تأیید مدیرعامل است.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {d.approvals.length === 0 && <p className="text-sm text-muted-foreground">مصوبه‌ای ثبت نشده است.</p>}
            {d.approvals.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs">
                <Badge variant={a.decision === "approved" ? "default" : "destructive"} className={a.decision === "approved" ? "bg-state-success/10 text-state-success font-normal" : "font-normal"}>
                  {a.decision === "approved" ? "تأیید" : "رد"} · {a.level}
                </Badge>
                {a.note && <span>{a.note}</span>}
                <span className="text-muted-foreground">{formatJalali(a.decidedAt, { withTime: true })}</span>
              </div>
            ))}
            {can.approve && !["closed", "rejected"].includes(d.status) && (
              <ApprovalForm caseId={d.id} onDone={() => load()} />
            )}
          </CardContent>
        </Card>

        {/* Tasks */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><Clock className="h-4 w-4 text-primary" /> پیگیری‌ها و موعدها</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {d.tasks.length === 0 && <p className="text-sm text-muted-foreground">کاری ثبت نشده است.</p>}
            {d.tasks.map((t) => (
              <div key={t.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-lg px-3 py-2 text-xs ${t.overdue ? "bg-destructive/10" : "bg-muted/40"}`}>
                <span className="font-medium">{t.title}{t.overdue && <Badge variant="destructive" className="ms-1.5 h-5 px-1.5 text-[10px]">معوق</Badge>}</span>
                <span className="text-muted-foreground">موعد: {formatJalali(t.dueAt)}</span>
                <Badge variant="outline" className="font-normal">{t.status === "done" ? "انجام‌شده" : t.status === "open" ? "در جریان" : "لغوشده"}</Badge>
                {can.update && t.status === "open" && (
                  <Button size="sm" variant="ghost" className="h-6" disabled={pending}
                    onClick={() => act(() => apiFetch(`/api/v1/office/cases/tasks/${t.id}`, { method: "PATCH" }), "کار انجام‌شده علامت خورد.")}>
                    انجام شد
                  </Button>
                )}
              </div>
            ))}
            {can.update && !["closed", "rejected"].includes(d.status) && <TaskForm caseId={d.id} onDone={() => load()} />}
          </CardContent>
        </Card>

        {/* Assistance */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><Wallet className="h-4 w-4 text-primary" /> کمک‌ها و پرداخت‌ها</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {d.assistance.length === 0 && <p className="text-sm text-muted-foreground">کمی ثبت نشده است.</p>}
            {d.assistance.map((a) => (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs">
                <span className="font-medium">{ASSIST_KIND_FA[a.kind] ?? a.kind}{a.amountToman != null ? ` · ${formatMoney(a.amountToman)}` : ""}</span>
                <Badge variant="outline" className="font-normal">{ASSIST_STATUS_FA[a.status] ?? a.status}</Badge>
                {a.status === "proposed" && can.assistanceApprove && a.proposedById !== "me" && (
                  <Button size="sm" variant="outline" className="h-7 text-state-success" disabled={pending}
                    onClick={() => act(() => apiFetch(`/api/v1/office/assistance/${a.id}`, { method: "POST", body: { action: "approve" } }), "کمک تأیید شد.")}>
                    تأیید
                  </Button>
                )}
                {a.status === "approved" && can.assistanceApprove && (
                  <Button size="sm" variant="outline" className="h-7" disabled={pending}
                    onClick={() => act(() => apiFetch(`/api/v1/office/assistance/${a.id}`, { method: "POST", body: { action: "disburse" } }), "پرداخت ثبت شد.")}>
                    ثبت پرداخت
                  </Button>
                )}
              </div>
            ))}
            {can.propose && !["closed", "rejected"].includes(d.status) && <AssistanceForm caseId={d.id} onDone={() => load()} />}
          </CardContent>
        </Card>

        {/* Interactions / visits */}
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><NotebookPen className="h-4 w-4 text-primary" /> بازدیدها و تماس‌ها</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {d.interactions.length === 0 && <p className="text-sm text-muted-foreground">موردی ثبت نشده است.</p>}
            {d.interactions.map((i) => (
              <div key={i.id} className="rounded-lg bg-muted/40 px-3 py-2 text-xs">
                <div className="flex items-center justify-between">
                  <span>{({ note: "یادداشت", call: "تماس", sms: "پیامک", email: "ایمیل", visit: "بازدید", meeting: "جلسه" })[i.kind] ?? i.kind}</span>
                  <span className="text-muted-foreground">{formatJalali(i.occurredAt, { withTime: true })}</span>
                </div>
                <p className="mt-1">{i.summary}</p>
              </div>
            ))}
            {can.update && <CaseInteractionForm caseId={d.id} onDone={() => load()} />}
          </CardContent>
        </Card>
      </div>

      {/* Timeline */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="flex items-center gap-2 text-base"><History className="h-4 w-4 text-primary" /> خط زمانی پرونده</CardTitle>
        </CardHeader>
        <CardContent>
          <ol className="relative space-y-3 border-s ps-5">
            {d.timeline.map((e, i) => (
              <li key={`${e.kind}-${i}`} className="text-sm">
                <span className="absolute -start-1.5 mt-1.5 h-3 w-3 rounded-full border-2 border-card bg-primary" style={{ insetInlineStart: "-6px" }} />
                <p className="font-medium">{e.titleFa}</p>
                {e.detail && <p className="text-xs text-muted-foreground">{e.detail}</p>}
                <p className="text-[11px] text-muted-foreground">{formatJalali(e.at, { withTime: true })}</p>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      <DocumentsPanel basePath={`/api/v1/office/cases/${d.id}`} docs={d.documents} canUpload={can.uploadDoc} onUploaded={() => load()} />

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <ClipboardList className="h-3.5 w-3.5" /> نسخه: {toFaDigits(d.version)} — همه تغییرات با قفل خوش‌بینانه محافظت و در سجل حسابرسی ثبت می‌شود.
      </p>
    </div>
  );
}

function Amount({ label, value, plain }: { label: string; value: number | null; plain?: boolean }) {
  return (
    <div className="rounded-xl bg-muted/50 p-3">
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm font-bold ltr-iso">{value == null ? "—" : formatMoney(value)}</p>
      {plain && <span className="sr-only">plain</span>}
    </div>
  );
}

function WorkflowPanel({ d, can, pending, act }: {
  d: CaseDetail;
  can: { update: boolean; approve: boolean; close: boolean };
  pending: boolean;
  act: (fn: () => Promise<unknown>, ok: string) => Promise<void>;
}) {
  const [target, setTarget] = useState("");
  const [reason, setReason] = useState("");
  const targets = d.allowedTransitions;
  const needsPerm = (t: string) =>
    (t === "approved" && !can.approve) || (t === "rejected" && !can.approve) || (t === "closed" && !can.close);
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {targets.length === 0 && <p className="text-sm text-muted-foreground">گذاری از این وضعیت مجاز نیست.</p>}
        {targets.map((t) => (
          <button
            key={t}
            onClick={() => setTarget(t)}
            disabled={needsPerm(t)}
            className={`rounded-lg border px-3 py-1.5 text-xs transition-colors ${
              target === t ? "border-primary bg-primary text-primary-foreground" : needsPerm(t) ? "cursor-not-allowed text-muted-foreground/50" : "hover:bg-muted"
            }`}
            title={needsPerm(t) ? "بدون مجوز لازم" : undefined}
          >
            {STATUS_TARGET_FA[t] ?? t}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="دلیل گذار (برای بستن الزامی)…" maxLength={500} />
        <Button
          size="sm"
          disabled={!target || pending}
          onClick={async () => {
            await act(
              () => apiFetch(`/api/v1/office/cases/${d.id}/status`, { method: "POST", body: { toStatus: target, reason: reason || undefined } }),
              `وضعیت به «${STATUS_TARGET_FA[target] ?? target}» تغییر کرد.`,
            );
            setTarget("");
            setReason("");
          }}
        >
          اعمال گذار
        </Button>
      </div>
    </div>
  );
}

function AssignWorkerPanel({ caseId, reload, pending }: { caseId: string; onDone: () => void; reload: () => void; pending: boolean }) {
  const [workerId, setWorkerId] = useState("");
  const [workers, setWorkers] = useState<Array<{ id: string; displayNameFa: string; roles: Array<{ code: string }> }>>([]);
  useEffect(() => {
    apiFetch<Array<{ id: string; displayNameFa: string; roles: Array<{ code: string }> }>>("/api/v1/office/users?pageSize=100")
      .then((rows) => setWorkers(rows.filter((u) => u.roles.some((r) => ["SOCIAL_WORKER", "SOCIAL_WORK_MANAGER"].includes(r.code)))))
      .catch(() => undefined);
  }, []);
  return (
    <div className="flex gap-2 border-t pt-3">
      <select value={workerId} onChange={(e) => setWorkerId(e.target.value)} className="h-9 flex-1 rounded-xl border bg-card px-3 text-sm">
        <option value="">انتخاب مددکار…</option>
        {workers.map((w) => <option key={w.id} value={w.id}>{w.displayNameFa}</option>)}
      </select>
      <Button size="sm" disabled={!workerId || pending} onClick={async () => {
        await ensureCsrf();
        await apiFetch(`/api/v1/office/cases/${caseId}/assignments`, { method: "POST", body: { socialWorkerId: workerId, isPrimary: true } }).catch(() => undefined);
        setWorkerId("");
        reload();
      }}>انتساب</Button>
    </div>
  );
}

function AssessmentForm({ caseId, onDone }: { caseId: string; onDone: () => void }) {
  const [kind, setKind] = useState("social");
  const [summary, setSummary] = useState("");
  const [recommendation, setRecommendation] = useState("");
  const [result, setResult] = useState("");
  const [pending, setPending] = useState(false);
  return (
    <div className="space-y-2 border-t pt-3">
      <div className="flex flex-wrap gap-2">
        <Select value={kind} onValueChange={setKind}>
          <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
          <SelectContent>
            {Object.entries(KIND_FA).map(([c, l]) => <SelectItem key={c} value={c}>{l}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={result || "none"} onValueChange={(v) => setResult(v === "none" ? "" : v)}>
          <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="none">— نتیجه —</SelectItem>
            <SelectItem value="pass">مثبت</SelectItem>
            <SelectItem value="fail">منفی</SelectItem>
            <SelectItem value="unclear">نامشخص</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <Textarea value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="خلاصه نیاز (محدود)…" rows={2} maxLength={5000} />
      <Input value={recommendation} onChange={(e) => setRecommendation(e.target.value)} placeholder="توصیه…" maxLength={2000} />
      <Button size="sm" variant="outline" disabled={pending || summary.trim().length < 2} onClick={async () => {
        setPending(true);
        try {
          await ensureCsrf();
          await apiFetch(`/api/v1/office/cases/${caseId}/assessments`, {
            method: "POST",
            body: { kind, needsSummary: summary, recommendation: recommendation || undefined, result: result || undefined },
          });
          setSummary("");
          setRecommendation("");
          setResult("");
          onDone();
        } finally {
          setPending(false);
        }
      }}>ثبت ارزیابی</Button>
    </div>
  );
}

function ApprovalForm({ caseId, onDone }: { caseId: string; onDone: () => void }) {
  const [note, setNote] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-2 border-t pt-3">
      <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="یادداشت مصوبه…" maxLength={1000} />
      {error && <p className="text-xs text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button size="sm" variant="outline" className="text-state-success" disabled={pending} onClick={async () => {
          setPending(true);
          setError(null);
          try {
            await ensureCsrf();
            await apiFetch(`/api/v1/office/cases/${caseId}/approvals`, { method: "POST", body: { decision: "approved", note: note || undefined } });
            setNote("");
            onDone();
          } catch (err) {
            setError(err instanceof ApiClientError ? err.userMessage : "خطا");
          } finally {
            setPending(false);
          }
        }}>ثبت تأیید</Button>
        <Button size="sm" variant="outline" className="text-destructive" disabled={pending} onClick={async () => {
          setPending(true);
          setError(null);
          try {
            await ensureCsrf();
            await apiFetch(`/api/v1/office/cases/${caseId}/approvals`, { method: "POST", body: { decision: "rejected", note: note || undefined } });
            setNote("");
            onDone();
          } catch (err) {
            setError(err instanceof ApiClientError ? err.userMessage : "خطا");
          } finally {
            setPending(false);
          }
        }}>ثبت رد</Button>
      </div>
    </div>
  );
}

function TaskForm({ caseId, onDone }: { caseId: string; onDone: () => void }) {
  const [title, setTitle] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [pending, setPending] = useState(false);
  return (
    <div className="flex flex-wrap gap-2 border-t pt-3">
      <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="کار پیگیری…" className="min-w-40 flex-1" maxLength={200} />
      <Input type="date" dir="ltr" value={dueAt} onChange={(e) => setDueAt(e.target.value)} className="w-36" />
      <Button size="sm" variant="outline" disabled={pending || !title || !dueAt} onClick={async () => {
        setPending(true);
        try {
          await ensureCsrf();
          await apiFetch(`/api/v1/office/cases/${caseId}/tasks`, {
            method: "POST",
            body: { title, dueAt: new Date(`${dueAt}T09:00:00Z`).toISOString(), kind: "follow_up" },
          });
          setTitle("");
          setDueAt("");
          onDone();
        } finally {
          setPending(false);
        }
      }}>افزودن</Button>
    </div>
  );
}

function AssistanceForm({ caseId, onDone }: { caseId: string; onDone: () => void }) {
  const [kind, setKind] = useState("cash");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [pending, setPending] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-2 border-t pt-3">
      <Select value={kind} onValueChange={setKind}>
        <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
        <SelectContent>
          {Object.entries(ASSIST_KIND_FA).map(([c, l]) => <SelectItem key={c} value={c}>{l}</SelectItem>)}
        </SelectContent>
      </Select>
      <Input dir="ltr" className="w-36 text-left" inputMode="numeric" placeholder="مبلغ تومان" value={amount} onChange={(e) => setAmount(e.target.value)} />
      <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="شرح…" className="min-w-32 flex-1" maxLength={1000} />
      <Button size="sm" variant="outline" disabled={pending} onClick={async () => {
        setPending(true);
        try {
          await ensureCsrf();
          await apiFetch(`/api/v1/office/cases/${caseId}/assistance`, {
            method: "POST",
            body: { kind, amountToman: amount ? Number(amount.replace(/[^\d]/g, "")) : undefined, description: description || undefined },
          });
          setAmount("");
          setDescription("");
          onDone();
        } finally {
          setPending(false);
        }
      }}>پیشنهاد کمک</Button>
    </div>
  );
}

function CaseInteractionForm({ caseId, onDone }: { caseId: string; onDone: () => void }) {
  const [kind, setKind] = useState("visit");
  const [summary, setSummary] = useState("");
  const [pending, setPending] = useState(false);
  return (
    <div className="flex flex-wrap gap-2 border-t pt-3">
      <Select value={kind} onValueChange={setKind}>
        <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="visit">بازدید</SelectItem>
          <SelectItem value="call">تماس</SelectItem>
          <SelectItem value="sms">پیامک</SelectItem>
          <SelectItem value="note">یادداشت</SelectItem>
          <SelectItem value="meeting">جلسه</SelectItem>
        </SelectContent>
      </Select>
      <Input value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="خلاصه…" className="min-w-40 flex-1" maxLength={2000} />
      <Button size="sm" variant="outline" disabled={pending || summary.trim().length < 2} onClick={async () => {
        setPending(true);
        try {
          await ensureCsrf();
          await apiFetch(`/api/v1/office/cases/${caseId}/interactions`, { method: "POST", body: { kind, summary, isInternal: true } });
          setSummary("");
          onDone();
        } finally {
          setPending(false);
        }
      }}>ثبت</Button>
    </div>
  );
}
