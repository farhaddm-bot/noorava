"use client";

/**
 * Monitoring console (STAGE 6 §9) — security events, integration health,
 * system health, background job runs and backup status. Read-only; job
 * triggering requires monitor.job.run.
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";

interface Console {
  security: {
    window: { failedLogins: number; denials: number; failedOps: number; lockouts: number; activeSessions: number };
    recent: Array<{ id: string; at: string; action: string; entityType: string; ip: string | null; success: boolean }>;
  };
  integrations: {
    paymentGateway: { lastCallback: string | null; lastStatus: string | null; totalTransactions: number; failedTransactions: number };
    sms: { mode: string; lastMessage: { status: string; createdAt: string } | null };
    email: { mode: string; lastMessage: { status: string; createdAt: string } | null };
    outbound: { scheduled: number; failed: number };
  };
  system: {
    uptime: number; nodeVersion: string; dbSizeBytes: number | null; users: number; activeStaff: number;
    auditEvents24h: number; tasks: { open: number; overdue: number }; lastJob: { jobKind: string; status: string; startedAt: string } | null;
    memoryRssMb: number;
  };
  backups: { last: { startedAt: string; kind: string; status: string; storageLabel: string } | null; lastSuccess: { startedAt: string } | null; last30Days: number };
  jobs: Array<{ id: string; jobKind: string; status: string; startedAt: string; finishedAt: string | null; error: string | null; triggeredBy: string | null }>;
}

const JOB_FA: Record<string, string> = {
  recurring_charges: "شارژ کمک‌های مستمر", message_dispatch: "ارسال پیام‌های زمان‌بندی‌شده",
  task_escalation: "ارتقاء وظایف معوق", task_reminders: "یادآورهای وظیفه",
  cms_sweep: "انتشار محتوای زمان‌بندی‌شده", ledger_sync: "همگام‌سازی دفتر", campaign_sweep: "پویش کمپین‌ها",
};

export function MonitoringConsole({ canRunJobs }: { canRunJobs: boolean }) {
  const [data, setData] = useState<Console | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const load = useCallback(() => {
    apiFetch<Console>("/api/v1/office/monitoring").then((d) => setData(d ?? null)).catch(() => setData(null));
  }, []);
  useEffect(load, [load]);

  const runJob = async (jobKind: string) => {
    setBusy(true); setMsg("");
    try {
      await apiFetch("/api/v1/office/monitoring/jobs", { method: "POST", body: { jobKind } });
      setMsg(`پیش‌کارت «${JOB_FA[jobKind] ?? jobKind}» اجرا شد.`);
      load();
    } catch (e) {
      setMsg(e instanceof ApiClientError ? e.userMessage : "خطا");
    } finally { setBusy(false); }
  };

  if (!data) return <Loader2 className="h-5 w-5 animate-spin" />;
  const s = data.security.window;

  return (
    <div className="space-y-4">
      {msg && <p className="rounded-lg bg-muted px-3 py-2 text-xs">{msg}</p>}

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader><CardTitle className="text-sm">امنیت (۲۴ ساعت)</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-xs">
            <p>ورود ناموفق: <span className="ltr-iso font-bold">{toFaDigits(s.failedLogins)}</span></p>
            <p>دسترسی غیرمجاز: <span className="ltr-iso font-bold">{toFaDigits(s.denials)}</span></p>
            <p>عملیات ناموفق: <span className="ltr-iso font-bold">{toFaDigits(s.failedOps)}</span></p>
            <p>حساب‌های قفل: <span className="ltr-iso font-bold">{toFaDigits(s.lockouts)}</span></p>
            <p>نشست‌های فعال: <span className="ltr-iso font-bold">{toFaDigits(s.activeSessions)}</span></p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">سلامت یکپارچگی‌ها</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-xs">
            <p>درگاه پرداخت: آخرین تماس {data.integrations.paymentGateway.lastCallback ? formatJalali(data.integrations.paymentGateway.lastCallback) : "—"} ({data.integrations.paymentGateway.lastStatus ?? "—"})</p>
            <p>پیامک: حالت {data.integrations.sms.mode === "console" ? "کنسول" : data.integrations.sms.mode} — آخرین {data.integrations.sms.lastMessage?.status ?? "—"}</p>
            <p>ایمیل: حالت {data.integrations.email.mode === "console" ? "کنسول" : data.integrations.email.mode} — آخرین {data.integrations.email.lastMessage?.status ?? "—"}</p>
            <p>خروجی: زمان‌بندی <span className="ltr-iso">{toFaDigits(data.integrations.outbound.scheduled)}</span> · ناموفق <span className="ltr-iso">{toFaDigits(data.integrations.outbound.failed)}</span></p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">سلامت سیستم</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-xs">
            <p>کاربران: <span className="ltr-iso">{toFaDigits(data.system.users)}</span> · کارکنان فعال: <span className="ltr-iso">{toFaDigits(data.system.activeStaff)}</span></p>
            <p>وظایف باز: <span className="ltr-iso">{toFaDigits(data.system.tasks.open)}</span> · معوق: <span className="ltr-iso">{toFaDigits(data.system.tasks.overdue)}</span></p>
            <p>رویدادهای حسابرسی ۲۴س: <span className="ltr-iso">{toFaDigits(data.system.auditEvents24h)}</span></p>
            <p>اندازهٔ DB: <span className="ltr-iso">{data.system.dbSizeBytes ? `${Math.round(data.system.dbSizeBytes / 1024 / 1024 * 10) / 10} MB` : "—"}</span></p>
            <p>Node <span className="ltr-iso">{data.system.nodeVersion}</span> · حافظه <span className="ltr-iso">{toFaDigits(data.system.memoryRssMb)} MB</span></p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">پشتیبان‌گیری</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-xs">
            <p>آخرین ثبت: {data.backups.last ? `${formatJalali(data.backups.last.startedAt)} — ${data.backups.last.kind} (${data.backups.last.status})` : "—"}</p>
            <p>آخرین موفق: {data.backups.lastSuccess ? formatJalali(data.backups.lastSuccess.startedAt) : "—"}</p>
            <p>ثبت‌های ۳۰ روز: <span className="ltr-iso">{toFaDigits(data.backups.last30Days)}</span></p>
          </CardContent>
        </Card>
      </div>

      {canRunJobs && (
        <Card>
          <CardHeader><CardTitle className="text-sm">اجرای پیش‌کارها (Background jobs)</CardTitle></CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {Object.entries(JOB_FA).map(([k, v]) => (
              <Button key={k} size="sm" variant="outline" disabled={busy} onClick={() => runJob(k)}>{v}</Button>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader><CardTitle className="text-sm">رویدادهای امنیتی اخیر</CardTitle></CardHeader>
          <CardContent>
            <table className="w-full text-right text-xs">
              <thead><tr className="text-muted-foreground"><th className="py-1">زمان</th><th>رویداد</th><th>موجودیت</th><th>IP</th></tr></thead>
              <tbody>
                {data.security.recent.map((r) => (
                  <tr key={r.id} className="border-t">
                    <td className="py-1.5">{formatJalali(r.at, { withTime: true })}</td>
                    <td className="ltr-iso">{r.action}</td>
                    <td className="ltr-iso">{r.entityType}</td>
                    <td className="ltr-iso">{r.ip ?? "—"}</td>
                  </tr>
                ))}
                {data.security.recent.length === 0 && <tr><td colSpan={4} className="py-3 text-muted-foreground">رویدادی نیست.</td></tr>}
              </tbody>
            </table>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle className="text-sm">وضعیت پیش‌کارها</CardTitle></CardHeader>
          <CardContent>
            <table className="w-full text-right text-xs">
              <thead><tr className="text-muted-foreground"><th className="py-1">پیش‌کار</th><th>وضعیت</th><th>شروع</th><th>پایان</th></tr></thead>
              <tbody>
                {data.jobs.map((j) => (
                  <tr key={j.id} className="border-t">
                    <td className="py-1.5">{JOB_FA[j.jobKind] ?? j.jobKind}</td>
                    <td><Badge variant={j.status === "success" ? "default" : j.status === "failed" ? "destructive" : "secondary"}>{j.status === "success" ? "موفق" : j.status === "failed" ? "ناموفق" : "در جریان"}</Badge></td>
                    <td>{formatJalali(j.startedAt, { withTime: true })}</td>
                    <td>{j.finishedAt ? formatJalali(j.finishedAt, { withTime: true }) : "—"}</td>
                  </tr>
                ))}
                {data.jobs.length === 0 && <tr><td colSpan={4} className="py-3 text-muted-foreground">اجرایی ثبت نشده است.</td></tr>}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
