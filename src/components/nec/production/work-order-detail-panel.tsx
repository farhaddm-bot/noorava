"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { StatusBadge } from "@/components/nec/shared/status-badge";
import { Loader2 } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";
import { formatMoney } from "@/lib/money";

interface Task {
  id: string; taskNo: string; quantity: number; completedQty: number; status: string; progressPercent: number;
  instructions: string | null; dueOn: string | null;
  producer: { id: string; producerNo: string; person: { firstName: string; lastName: string } };
}
interface Inspection { id: string; result: string; passedQty: number; rejectedQty: number; findings: string | null; inspectedAt: string }
interface WorkOrder {
  id: string; workOrderNo: string; titleFa: string; targetQty: number; producedQty: number;
  status: string; materialCostToman: number; otherCostToman: number; notes: string | null;
  product: { nameFa: string; sku: string } | null;
  workshop: { nameFa: string } | null;
  tasks: Task[]; inspections: Inspection[];
}

export function WorkOrderDetailPanel({ workOrderId, perms }: { workOrderId: string; perms: { manage: boolean; inventoryIssue: boolean; inventoryReceipt: boolean } }) {
  const [wo, setWo] = useState<WorkOrder | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [producers, setProducers] = useState<Array<{ id: string; name: string }>>([]);
  const [taskForm, setTaskForm] = useState({ producerId: "", quantity: "10", instructions: "", dueOn: "" });
  const [materials, setMaterials] = useState<Array<{ id: string; sku: string; nameFa: string }>>([]);
  const [matForm, setMatForm] = useState({ itemId: "", quantity: "1" });
  const [qcForm, setQcForm] = useState({ result: "pass", passedQty: "0", rejectedQty: "0", findings: "" });
  const [fgQty, setFgQty] = useState("0");

  const load = useCallback(() => {
    fetch(`/api/v1/office/production/work-orders/${workOrderId}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setWo(j?.data ?? null))
      .catch(() => setWo(null));
    fetch("/api/v1/office/producers?pageSize=50", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setProducers((j?.data ?? []).map((p: { id: string; person: { firstName: string; lastName: string } }) => ({ id: p.id, name: `${p.person.firstName} ${p.person.lastName}` }))))
      .catch(() => undefined);
    fetch("/api/v1/office/inventory/balances?pageSize=100", { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setMaterials((j?.data ?? []).filter((i: { kind: string }) => i.kind === "raw_material").map((i: { id: string; sku: string; nameFa: string }) => ({ id: i.id, sku: i.sku, nameFa: i.nameFa }))))
      .catch(() => undefined);
  }, [workOrderId]);
  useEffect(load, [load]);

  const act = async (fn: () => Promise<unknown>, key: string) => {
    setBusy(key); setMsg("");
    try { await fn(); load(); }
    catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(""); }
  };

  if (!wo) return <Card><CardContent className="p-8 text-center text-muted-foreground">در حال بارگذاری…</CardContent></Card>;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-extrabold">{wo.titleFa}</h1>
            <StatusBadge family="workorder" value={wo.status} />
          </div>
          <p className="text-sm text-muted-foreground ltr-iso">{wo.workOrderNo} · {wo.product?.nameFa ?? "بدون محصول"} · {wo.workshop?.nameFa ?? "بدون کارگاه"}</p>
        </div>
        {perms.manage && (
          <Select value="" onValueChange={(to) => act(() => apiFetch(`/api/v1/office/production/work-orders/${workOrderId}/actions`, { method: "POST", body: { to } }), "st")}>
            <SelectTrigger className="w-44"><SelectValue placeholder="تغییر وضعیت…" /></SelectTrigger>
            <SelectContent>
              {["released", "in_progress", "quality_hold", "completed", "cancelled"].map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
            </SelectContent>
          </Select>
        )}
      </div>

      <div className="grid gap-4 md:grid-cols-4">
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">تولید</p><p className="text-xl font-extrabold">{toFaDigits(wo.producedQty)}/{toFaDigits(wo.targetQty)}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">هزینه مواد</p><p className="text-lg font-extrabold">{formatMoney(wo.materialCostToman)}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">سایر هزینه‌ها</p><p className="text-lg font-extrabold">{formatMoney(wo.otherCostToman)}</p></CardContent></Card>
        <Card><CardContent className="p-4"><p className="text-xs text-muted-foreground">تکالیف فعال</p><p className="text-xl font-extrabold">{toFaDigits(wo.tasks.filter((t) => ["assigned", "in_progress", "submitted"].includes(t.status)).length)}</p></CardContent></Card>
      </div>

      {msg && <p className="text-destructive text-sm">{msg}</p>}

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Tasks */}
        <Card><CardContent className="p-0">
          <div className="flex items-center justify-between border-b p-3">
            <p className="text-sm font-bold">تکالیف تولیدگران</p>
            {perms.manage && (
              <Dialog>
                <DialogTrigger asChild><Button size="sm" variant="outline">واگذاری تکلیف</Button></DialogTrigger>
                <DialogContent>
                  <DialogHeader><DialogTitle>واگذاری تکلیف تولید</DialogTitle></DialogHeader>
                  <div className="space-y-3 text-sm">
                    <Select value={taskForm.producerId} onValueChange={(v) => setTaskForm({ ...taskForm, producerId: v })}>
                      <SelectTrigger><SelectValue placeholder="انتخاب تولیدگر…" /></SelectTrigger>
                      <SelectContent>{producers.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}</SelectContent>
                    </Select>
                    <Input placeholder="تعداد" inputMode="numeric" value={taskForm.quantity} onChange={(e) => setTaskForm({ ...taskForm, quantity: e.target.value })} />
                    <Textarea placeholder="دستورالعمل تولید" value={taskForm.instructions} onChange={(e) => setTaskForm({ ...taskForm, instructions: e.target.value })} />
                    <Input type="date" value={taskForm.dueOn} onChange={(e) => setTaskForm({ ...taskForm, dueOn: e.target.value })} />
                    <Button className="w-full" disabled={!taskForm.producerId || busy === "task"} onClick={() => act(() => apiFetch("/api/v1/office/production/tasks", { method: "POST", body: {
                      workOrderId, producerId: taskForm.producerId, quantity: Number(taskForm.quantity),
                      instructions: taskForm.instructions || undefined, dueOn: taskForm.dueOn || undefined,
                    }}), "task")}>
                      {busy === "task" ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : null} واگذاری
                    </Button>
                  </div>
                </DialogContent>
              </Dialog>
            )}
          </div>
          <table className="w-full text-[13px]">
            <tbody>
              {wo.tasks.map((t) => (
                <tr key={t.id} className="border-b last:border-0">
                  <td className="p-3">
                    <p className="font-medium">{t.producer.person.firstName} {t.producer.person.lastName}</p>
                    <p className="ltr-iso text-xs text-muted-foreground">{t.taskNo} · {toFaDigits(t.completedQty)}/{toFaDigits(t.quantity)} · {toFaDigits(t.progressPercent)}٪</p>
                  </td>
                  <td className="p-3"><StatusBadge family="ptask" value={t.status} /></td>
                  <td className="p-3 space-x-1 rtl:space-x-reverse">
                    {perms.manage && t.status === "submitted" && (
                      <>
                        <Button size="sm" variant="outline" disabled={busy === `t-${t.id}`} onClick={() => act(() => apiFetch(`/api/v1/office/production/tasks/${t.id}/actions`, { method: "POST", body: { action: "approve" } }), `t-${t.id}`)}>تأیید</Button>
                        <Button size="sm" variant="outline" disabled={busy === `t-${t.id}`} onClick={() => act(() => apiFetch(`/api/v1/office/production/tasks/${t.id}/actions`, { method: "POST", body: { action: "reject", reviewNote: "نیاز به اصلاح" } }), `t-${t.id}`)}>رد</Button>
                      </>
                    )}
                  </td>
                </tr>
              ))}
              {wo.tasks.length === 0 && <tr><td className="p-6 text-center text-muted-foreground text-sm">تکلیفی واگذار نشده است.</td></tr>}
            </tbody>
          </table>
        </CardContent></Card>

        {/* Materials + QC + finished goods */}
        <div className="space-y-4">
          {perms.inventoryIssue && (
            <Card><CardContent className="space-y-3 p-4">
              <p className="text-sm font-bold">مصرف مواد اولیه</p>
              <div className="flex gap-2">
                <select className="flex-1 rounded-md border bg-background p-2 text-sm" value={matForm.itemId} onChange={(e) => setMatForm({ ...matForm, itemId: e.target.value })}>
                  <option value="">انتخاب ماده…</option>
                  {materials.map((m) => <option key={m.id} value={m.id}>{m.nameFa}</option>)}
                </select>
                <Input className="w-24" inputMode="numeric" value={matForm.quantity} onChange={(e) => setMatForm({ ...matForm, quantity: e.target.value })} />
                <Button size="sm" disabled={!matForm.itemId || busy === "mat"} onClick={() => act(() => apiFetch(`/api/v1/office/production/work-orders/${workOrderId}/materials`, { method: "POST", body: { lines: [{ itemId: matForm.itemId, quantity: Number(matForm.quantity) }] } }), "mat")}>مصرف</Button>
              </div>
            </CardContent></Card>
          )}
          {perms.manage && (
            <Card><CardContent className="space-y-3 p-4">
              <p className="text-sm font-bold">کنترل کیفیت</p>
              <div className="grid grid-cols-3 gap-2">
                <Select value={qcForm.result} onValueChange={(v) => setQcForm({ ...qcForm, result: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pass">قبول</SelectItem>
                    <SelectItem value="fail">رد</SelectItem>
                    <SelectItem value="rework">بازکاری</SelectItem>
                  </SelectContent>
                </Select>
                <Input placeholder="قبول" inputMode="numeric" value={qcForm.passedQty} onChange={(e) => setQcForm({ ...qcForm, passedQty: e.target.value })} />
                <Input placeholder="مردود" inputMode="numeric" value={qcForm.rejectedQty} onChange={(e) => setQcForm({ ...qcForm, rejectedQty: e.target.value })} />
              </div>
              <Textarea placeholder="یافته‌ها" value={qcForm.findings} onChange={(e) => setQcForm({ ...qcForm, findings: e.target.value })} />
              <Button size="sm" disabled={busy === "qc"} onClick={() => act(() => apiFetch("/api/v1/office/production/inspections", { method: "POST", body: {
                workOrderId, result: qcForm.result, passedQty: Number(qcForm.passedQty), rejectedQty: Number(qcForm.rejectedQty), findings: qcForm.findings || undefined,
              }}), "qc")}>ثبت بازرسی</Button>
              {wo.inspections.slice(0, 3).map((i) => (
                <p key={i.id} className="text-xs text-muted-foreground">{formatJalali(i.inspectedAt)} — {i.result} ({toFaDigits(i.passedQty)}/{toFaDigits(i.rejectedQty)}) {i.findings}</p>
              ))}
            </CardContent></Card>
          )}
          {perms.inventoryReceipt && (
            <Card><CardContent className="space-y-3 p-4">
              <p className="text-sm font-bold">ثبت کالای ساخته‌شده در انبار</p>
              <div className="flex gap-2">
                <Input className="w-32" inputMode="numeric" value={fgQty} onChange={(e) => setFgQty(e.target.value)} placeholder="تعداد" />
                <Button size="sm" disabled={busy === "fg" || !(Number(fgQty) > 0)} onClick={() => act(() => apiFetch(`/api/v1/office/production/work-orders/${workOrderId}/finished-goods`, { method: "POST", body: { quantity: Number(fgQty) } }), "fg")}>ثبت در انبار</Button>
              </div>
            </CardContent></Card>
          )}
        </div>
      </div>
    </div>
  );
}
