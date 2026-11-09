"use client";

/**
 * Transparency pipeline console (STAGE 5 §9) — draft → build → validate
 * (integrity + privacy scan) → review → approve (CEO) → publish (separate
 * person). Published snapshots are immutable; history is retained.
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Loader2, Plus } from "lucide-react";
import { formatJalali } from "@/lib/jalali";

interface Snapshot {
  id: string; snapshotNo: string; titleFa: string; periodStart: string; periodEnd: string;
  status: string; version: number; publishedAt: string | null; createdAt: string;
  validatedById: string | null; reviewedById: string | null; approvedById: string | null; createdById: string;
}
const STATUS_FA: Record<string, string> = {
  draft: "پیش‌نویس", validated: "اعتبارسنجی‌شده", reviewed: "بازبینی‌شده", approved: "تأییدشده", published: "منتشرشده", archived: "بایگانی",
};
const NEXT: Record<string, { action: string; label: string }> = {
  draft: { action: "build", label: "ساخت داده" },
  validated: { action: "review", label: "بازبینی" },
  reviewed: { action: "approve", label: "تأیید (مدیرعامل)" },
  approved: { action: "publish", label: "انتشار عمومی" },
  published: { action: "archive", label: "بایگانی" },
};

export function TransparencyConsole() {
  const [rows, setRows] = useState<Snapshot[] | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ titleFa: "", periodStart: new Date().toISOString().slice(0, 10), periodEnd: new Date().toISOString().slice(0, 10) });

  const load = useCallback(() => {
    fetch("/api/v1/office/transparency", { credentials: "same-origin", cache: "no-store" }).then((r) => r.json()).then((j) => setRows(j?.data ?? null)).catch(() => setRows(null));
  }, []);
  useEffect(load, [load]);

  const create = async () => {
    setBusy(true); setMsg("");
    try {
      await apiFetch("/api/v1/office/transparency", { method: "POST", body: form });
      setMsg("نسخهٔ شفافیت ساخته شد؛ سپس داده را بسازید و پایپ‌لاین را پیش ببرید.");
      setOpen(false);
      load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  const act = async (id: string, action: string) => {
    setBusy(true); setMsg("");
    try {
      await apiFetch(`/api/v1/office/transparency/${id}`, { method: "POST", body: { action } });
      load();
    } catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  if (!rows) return <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center justify-between text-base">
          نسخه‌های شفافیت مالی
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild><Button size="sm"><Plus className="me-1 h-4 w-4" /> نسخهٔ جدید</Button></DialogTrigger>
            <DialogContent>
              <DialogHeader><DialogTitle>ساخت نسخهٔ گزارش شفافیت</DialogTitle></DialogHeader>
              <div className="space-y-3 text-[13px]">
                <Input placeholder="عنوان (مثلاً گزارش شفافیت پاییز ۱۴۰۵)" value={form.titleFa} onChange={(e) => setForm({ ...form, titleFa: e.target.value })} />
                <div className="grid gap-2 sm:grid-cols-2">
                  <Input type="date" value={form.periodStart} onChange={(e) => setForm({ ...form, periodStart: e.target.value })} className="ltr-iso" />
                  <Input type="date" value={form.periodEnd} onChange={(e) => setForm({ ...form, periodEnd: e.target.value })} className="ltr-iso" />
                </div>
                <Button size="sm" disabled={busy || !form.titleFa} onClick={create}>{busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />} ایجاد</Button>
              </div>
            </DialogContent>
          </Dialog>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-[13px]">
        {msg && <p className="rounded-lg bg-muted px-3 py-2 text-xs">{msg}</p>}
        {rows.length === 0 && <p className="text-muted-foreground">نسخه‌ای ساخته نشده است.</p>}
        {rows.map((s) => {
          const next = NEXT[s.status];
          return (
            <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2">
              <span className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-mono font-bold ltr-iso">{s.snapshotNo}</span>
                <Badge variant={s.status === "published" ? "default" : s.status === "archived" ? "secondary" : "outline"} className="text-[10px]">{STATUS_FA[s.status] ?? s.status}</Badge>
                <span className="font-bold">{s.titleFa}</span>
                <span className="text-[10px] text-muted-foreground ltr-iso">{formatJalali(new Date(s.periodStart))} تا {formatJalali(new Date(s.periodEnd))}</span>
                <span className="text-[10px] text-muted-foreground">نسخهٔ {s.version}</span>
              </span>
              <span className="flex gap-1">
                {s.status === "draft" && (
                  <Button size="sm" variant="outline" className="h-7 px-2 text-xs" disabled={busy} onClick={() => act(s.id, "build")}>ساخت داده</Button>
                )}
                {next && s.status !== "draft" && s.status !== "published" && s.status !== "archived" && (
                  <Button size="sm" className="h-7 px-2 text-xs" disabled={busy} onClick={() => act(s.id, next.action)}>{next.label}</Button>
                )}
              </span>
            </div>
          );
        })}
        <p className="text-[11px] leading-relaxed text-muted-foreground">
          پایپ‌لاین انتشار: دادهٔ داخلی → اعتبارسنجی (توازن دفتر + اسکن حریم خصوصی) → بازبینی → تأیید مدیرعامل → انتشار عمومی (شخصِ متمایز از تأییدکننده) → نگهداشت تاریخچه. فقط نسخهٔ «منتشرشده» در صفحهٔ عمومی شفافیت نمایش داده می‌شود؛ هیچ نام خیر، شناسهٔ همراه نور یا شمارهٔ حساب در دادهٔ عمومی وارد نمی‌شود.
        </p>
      </CardContent>
    </Card>
  );
}
