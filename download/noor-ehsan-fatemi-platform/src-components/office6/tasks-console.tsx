"use client";

/**
 * Tasks console (STAGE 6 §3) — creation, assignment, priority, due dates,
 * status transitions, comments, reminders, escalation levels and business-entity
 * links. Assignees drive their own tasks; closing others' work needs task.close.
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";
import { formatJalali } from "@/lib/jalali";

interface Task {
  id: string; taskNo: string; titleFa: string; descriptionFa: string | null;
  status: string; priority: string; dueAt: string | null; escalationLevel: number;
  assigneeUser?: { id: string; displayNameFa: string } | null;
  creator?: { id: string; displayNameFa: string } | null;
  relatedEntityType: string | null; relatedLabel: string | null;
  _count?: { comments: number; attachments: number };
}
interface Detail extends Task {
  comments: Array<{ id: string; bodyFa: string; createdAt: string; author: { id: string; displayNameFa: string } }>;
  reminders: Array<{ id: string; remindAt: string; sentAt: string | null }>;
}

const STATUS_FA: Record<string, string> = { todo: "در انتظار", in_progress: "در جریان", blocked: "متوقف", done: "انجام‌شده", cancelled: "لغو" };
const PRIORITY_FA: Record<string, string> = { low: "کم", normal: "عادی", high: "زیاد", urgent: "فوری" };
const NEXT: Record<string, Array<{ to: string; label: string }>> = {
  todo: [{ to: "in_progress", label: "شروع" }, { to: "done", label: "انجام شد" }, { to: "cancelled", label: "لغو" }],
  in_progress: [{ to: "blocked", label: "توقف" }, { to: "done", label: "انجام شد" }],
  blocked: [{ to: "in_progress", label: "ادامه" }, { to: "cancelled", label: "لغو" }],
};

export function TasksConsole({ canCreate, canRunners }: { canCreate: boolean; canRunners: boolean }) {
  const [rows, setRows] = useState<Task[]>([]);
  const [mine, setMine] = useState(false);
  const [overdue, setOverdue] = useState(false);
  const [status, setStatus] = useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState({ titleFa: "", descriptionFa: "", assigneeUserId: "", priority: "normal", dueAt: "", relatedEntityType: "", relatedEntityId: "" });

  const load = useCallback(() => {
    const p = new URLSearchParams();
    if (mine) p.set("mine", "1");
    if (overdue) p.set("overdue", "1");
    if (status) p.set("status", status);
    apiFetch<Task[]>(`/api/v1/office/tasks?${p}`).then((d) => setRows(d ?? [])).catch(() => setRows([]));
  }, [mine, overdue, status]);
  useEffect(load, [load]);

  const openDetail = async (id: string) => {
    try { setDetail(await apiFetch<Detail>(`/api/v1/office/tasks/${id}`)); }
    catch { setDetail(null); }
  };

  const act = async (fn: () => Promise<unknown>, okMsg = "انجام شد.") => {
    setBusy(true); setMsg("");
    try { await fn(); setMsg(okMsg); load(); if (detail) await openDetail(detail.id); }
    catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  const create = () => act(async () => {
    await apiFetch("/api/v1/office/tasks", {
      method: "POST",
      body: {
        titleFa: form.titleFa,
        descriptionFa: form.descriptionFa || undefined,
        assigneeUserId: form.assigneeUserId || undefined,
        priority: form.priority,
        dueAt: form.dueAt || undefined,
        relatedEntityType: form.relatedEntityType || undefined,
        relatedEntityId: form.relatedEntityId || undefined,
      },
    });
    setForm({ titleFa: "", descriptionFa: "", assigneeUserId: "", priority: "normal", dueAt: "", relatedEntityType: "", relatedEntityId: "" });
  }, "وظیفه ثبت شد.");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> وظایف من</label>
        <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={overdue} onChange={(e) => setOverdue(e.target.checked)} /> معوق</label>
        <select className="rounded-md border bg-background px-2 py-1.5 text-xs" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">همهٔ وضعیت‌ها</option>
          {Object.entries(STATUS_FA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        {canRunners && (
          <div className="ms-auto flex gap-1">
            <Button size="sm" variant="outline" disabled={busy} onClick={() => act(() => apiFetch("/api/v1/office/tasks/runners", { method: "POST", body: { jobKind: "task_escalation" } }), "پویش ارتقاء اجرا شد.")}>پویش ارتقاء معوق‌ها</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => act(() => apiFetch("/api/v1/office/tasks/runners", { method: "POST", body: { jobKind: "task_reminders" } }), "یادآورها ارسال شد.")}>ارسال یادآورها</Button>
          </div>
        )}
      </div>
      {msg && <p className="rounded-lg bg-muted px-3 py-2 text-xs">{msg}</p>}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle className="text-sm">وظایف</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {rows.map((t) => (
              <button key={t.id} onClick={() => openDetail(t.id)}
                className={`w-full rounded-lg border p-3 text-right text-xs transition-colors hover:bg-muted/40 ${detail?.id === t.id ? "border-primary" : ""}`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">{t.titleFa}</span>
                  <span className="ltr-iso text-muted-foreground">{t.taskNo}</span>
                  <Badge variant="secondary">{STATUS_FA[t.status] ?? t.status}</Badge>
                  <Badge variant={t.priority === "urgent" ? "destructive" : t.priority === "high" ? "default" : "outline"}>{PRIORITY_FA[t.priority] ?? t.priority}</Badge>
                  {t.escalationLevel > 0 && <Badge variant="destructive">ارتقاء ×{t.escalationLevel}</Badge>}
                </div>
                <p className="mt-1 text-muted-foreground">
                  مسئول: {t.assigneeUser?.displayNameFa ?? "تخصیص‌نشده"} · موعد: {t.dueAt ? formatJalali(t.dueAt) : "—"}
                  {t.relatedEntityType && ` · متصل به: ${t.relatedEntityType}${t.relatedLabel ? ` (${t.relatedLabel})` : ""}`}
                </p>
              </button>
            ))}
            {rows.length === 0 && <p className="py-3 text-xs text-muted-foreground">وظیفه‌ای یافت نشد.</p>}
          </CardContent>
        </Card>

        <div className="space-y-4">
          {detail && (
            <Card>
              <CardHeader><CardTitle className="text-sm">{detail.titleFa} <span className="ltr-iso text-muted-foreground">({detail.taskNo})</span></CardTitle></CardHeader>
              <CardContent className="space-y-3 text-xs">
                {detail.descriptionFa && <p className="text-muted-foreground">{detail.descriptionFa}</p>}
                <div className="flex flex-wrap gap-1">
                  {(NEXT[detail.status] ?? []).map((n) => (
                    <Button key={n.to} size="sm" variant="outline" disabled={busy}
                      onClick={() => act(() => apiFetch(`/api/v1/office/tasks/${detail.id}/transition`, { method: "POST", body: { toStatus: n.to } }))}>
                      {n.label}
                    </Button>
                  ))}
                </div>
                <div>
                  <p className="mb-1 font-bold">یادداشت‌ها</p>
                  {detail.comments.map((c) => (
                    <div key={c.id} className="mb-1 rounded-lg bg-muted/40 px-2 py-1.5">
                      <p className="font-bold">{c.author.displayNameFa} <span className="text-muted-foreground">· {formatJalali(c.createdAt)}</span></p>
                      <p>{c.bodyFa}</p>
                    </div>
                  ))}
                  {detail.comments.length === 0 && <p className="text-muted-foreground">یادداشتی نیست.</p>}
                  <div className="mt-2 flex gap-1">
                    <Input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="یادداشت…" />
                    <Button size="sm" disabled={busy || !comment.trim()}
                      onClick={() => act(async () => { await apiFetch(`/api/v1/office/tasks/${detail.id}/comments`, { method: "POST", body: { bodyFa: comment } }); setComment(""); })}>ارسال</Button>
                  </div>
                </div>
                <div>
                  <p className="mb-1 font-bold">یادآورها</p>
                  {detail.reminders.map((r) => (
                    <p key={r.id} className="text-muted-foreground">{formatJalali(r.remindAt)} {r.sentAt ? "· ارسال‌شده" : "· در انتظار"}</p>
                  ))}
                  <div className="mt-2 flex gap-1">
                    <Input type="datetime-local" value={form.dueAt} onChange={(e) => setForm({ ...form, dueAt: e.target.value })} className="max-w-44" />
                    <Button size="sm" variant="outline" disabled={busy || !form.dueAt}
                      onClick={() => act(async () => { await apiFetch(`/api/v1/office/tasks/${detail.id}/reminders`, { method: "POST", body: { remindAt: new Date(form.dueAt).toISOString() } }); setForm({ ...form, dueAt: "" }); })}>یادآور</Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {canCreate && (
            <Card>
              <CardHeader><CardTitle className="text-sm">وظیفهٔ جدید</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                <Input placeholder="عنوان" value={form.titleFa} onChange={(e) => setForm({ ...form, titleFa: e.target.value })} />
                <textarea className="min-h-16 w-full rounded-md border bg-background px-2 py-2 text-xs" placeholder="توضیح" value={form.descriptionFa} onChange={(e) => setForm({ ...form, descriptionFa: e.target.value })} />
                <div className="grid grid-cols-2 gap-2">
                  <select className="rounded-md border bg-background px-2 py-2 text-xs" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                    {Object.entries(PRIORITY_FA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                  </select>
                  <Input type="date" value={form.dueAt} onChange={(e) => setForm({ ...form, dueAt: e.target.value })} />
                </div>
                <Input placeholder="شناسهٔ مسئول (اختیاری)" value={form.assigneeUserId} onChange={(e) => setForm({ ...form, assigneeUserId: e.target.value })} />
                <div className="grid grid-cols-2 gap-2">
                  <select className="rounded-md border bg-background px-2 py-2 text-xs" value={form.relatedEntityType} onChange={(e) => setForm({ ...form, relatedEntityType: e.target.value })}>
                    <option value="">بدون پیوند</option>
                    <option value="SupportCase">پروندهٔ حمایتی</option>
                    <option value="FinancialTransaction">تراکنش مالی</option>
                    <option value="Order">سفارش</option>
                    <option value="Campaign">کمپین</option>
                    <option value="Program">برنامهٔ توانمندسازی</option>
                    <option value="Internal">عملیات داخلی</option>
                  </select>
                  <Input placeholder="شناسهٔ موجودیت" value={form.relatedEntityId} onChange={(e) => setForm({ ...form, relatedEntityId: e.target.value })} />
                </div>
                <Button disabled={busy || !form.titleFa} onClick={create} className="w-full">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "ثبت وظیفه"}
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
