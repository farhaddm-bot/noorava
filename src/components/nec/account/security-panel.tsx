"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, ensureCsrf, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, Lock, LogOut, MonitorSmartphone, ShieldCheck, History } from "lucide-react";
import { formatJalali } from "@/lib/jalali";

interface SessionRow {
  id: string;
  portal: string;
  ip: string;
  userAgent: string;
  createdAt: string;
  lastSeenAt: string;
  absoluteExpiresAt: string;
  current: boolean;
}

interface HistoryRow {
  id: string;
  portal: string;
  success: boolean;
  reason: string | null;
  ip: string;
  createdAt: string;
}

/**
 * Security panel — password change, device/session visibility + revocation,
 * optional TOTP MFA, login history. Used by both portals via `portal` prop.
 */
export function SecurityPanel({ portal }: { portal: "public" | "office" }) {
  const qs = `?portal=${portal}`;
  return (
    <div className="space-y-6">
      <PasswordCard portal={portal} />
      <MfaCard portal={portal} />
      <SessionsCard portal={portal} />
      <LoginHistoryCard portal={portal} />
    </div>
  );
}

function PasswordCard({ portal }: { portal: string }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [pending, setPending] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    setMsg(null);
    try {
      await ensureCsrf();
      await apiFetch(`/api/v1/auth/password?portal=${portal}`, {
        method: "PUT",
        body: { currentPassword: current, newPassword: next },
      });
      setMsg({ kind: "ok", text: "رمز عبور تغییر کرد. سایر نشست‌ها بسته شدند." });
      setCurrent("");
      setNext("");
    } catch (err) {
      setMsg({ kind: "err", text: err instanceof ApiClientError ? err.userMessage : "خطای غیرمنتظره." });
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><Lock className="h-4 w-4 text-primary" /> تغییر رمز عبور</CardTitle>
        <CardDescription>با تغییر رمز، همه نشست‌های دیگر شما (هر دو پرتال) باطل می‌شوند.</CardDescription>
      </CardHeader>
      <CardContent>
        {msg && (
          <Alert variant={msg.kind === "ok" ? "default" : "destructive"} className={msg.kind === "ok" ? "border-state-success/40" : ""}>
            <AlertDescription>{msg.text}</AlertDescription>
          </Alert>
        )}
        <form onSubmit={submit} className="mt-2 grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="cur-pass">رمز عبور فعلی</Label>
            <Input id="cur-pass" type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="new-pass">رمز عبور جدید</Label>
            <Input id="new-pass" type="password" required minLength={10} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="h-4 w-4 animate-spin" />} ذخیره رمز جدید
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function MfaCard({ portal }: { portal: string }) {
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null);
  const [code, setCode] = useState("");
  const [disablePassword, setDisablePassword] = useState("");
  const [showDisable, setShowDisable] = useState(false);
  const [pending, setPending] = useState(false);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const load = useCallback(async () => {
    const me = await apiFetch<{ mfaEnabled?: boolean }>(`/api/v1/auth/me?portal=${portal}`);
    setEnabled(Boolean(me.mfaEnabled));
  }, [portal]);
  useEffect(() => {
    load().catch(() => setEnabled(false));
  }, [load]);

  async function start() {
    setPending(true);
    setMsg(null);
    try {
      await ensureCsrf();
      setSetup(await apiFetch(`/api/v1/auth/mfa/setup?portal=${portal}`, { method: "POST" }));
    } catch (err) {
      setMsg({ kind: "err", text: err instanceof ApiClientError ? err.userMessage : "خطا" });
    } finally {
      setPending(false);
    }
  }

  async function confirm() {
    setPending(true);
    setMsg(null);
    try {
      await ensureCsrf();
      await apiFetch(`/api/v1/auth/mfa/enable?portal=${portal}`, { method: "POST", body: { code } });
      setSetup(null);
      setCode("");
      setEnabled(true);
      setMsg({ kind: "ok", text: "ورود دومرحله‌ای فعال شد." });
    } catch (err) {
      setMsg({ kind: "err", text: err instanceof ApiClientError ? err.userMessage : "خطا" });
    } finally {
      setPending(false);
    }
  }

  async function disable() {
    setPending(true);
    setMsg(null);
    try {
      await ensureCsrf();
      await apiFetch(`/api/v1/auth/mfa/disable?portal=${portal}`, { method: "POST", body: { password: disablePassword } });
      setEnabled(false);
      setShowDisable(false);
      setDisablePassword("");
      setMsg({ kind: "ok", text: "ورود دومرحله‌ای غیرفعال شد." });
    } catch (err) {
      setMsg({ kind: "err", text: err instanceof ApiClientError ? err.userMessage : "خطا" });
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="h-4 w-4 text-primary" /> ورود دومرحله‌ای (اختیاری)</CardTitle>
        <CardDescription>با اپلیکیشن احراز هویت (Google Authenticator و مشابه) — کد ۶ رقمی هر ۳۰ ثانیه.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {msg && (
          <Alert variant={msg.kind === "ok" ? "default" : "destructive"} className={msg.kind === "ok" ? "border-state-success/40" : ""}>
            <AlertDescription>{msg.text}</AlertDescription>
          </Alert>
        )}
        {enabled === null && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
        {enabled === true && (
          <div className="flex items-center justify-between rounded-xl bg-muted/60 p-3">
            <span className="text-sm">وضعیت: <Badge className="bg-state-success/10 text-state-success">فعال</Badge></span>
            <Button variant="outline" size="sm" onClick={() => setShowDisable((v) => !v)}>غیرفعال‌سازی</Button>
          </div>
        )}
        {enabled === false && !setup && (
          <Button onClick={start} disabled={pending} size="sm">فعال‌سازی ورود دومرحله‌ای</Button>
        )}
        {setup && (
          <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
            <p className="text-sm">کلید را در اپلیکیشن احراز هویت وارد کنید:</p>
            <code className="ltr-iso block break-all rounded-lg bg-card p-2 text-xs">{setup.secret}</code>
            <p className="text-xs text-muted-foreground ltr-iso">{setup.uri}</p>
            <div className="flex gap-2">
              <Input dir="ltr" className="text-left tracking-[0.4em]" maxLength={6} inputMode="numeric" placeholder="------" value={code} onChange={(e) => setCode(e.target.value)} />
              <Button onClick={confirm} disabled={pending || code.length !== 6}>تأیید</Button>
              <Button variant="ghost" onClick={() => setSetup(null)}>انصراف</Button>
            </div>
          </div>
        )}
        {showDisable && enabled && (
          <div className="flex gap-2">
            <Input type="password" placeholder="رمز عبور فعلی" value={disablePassword} onChange={(e) => setDisablePassword(e.target.value)} />
            <Button variant="destructive" onClick={disable} disabled={pending || !disablePassword}>غیرفعال کن</Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function SessionsCard({ portal }: { portal: string }) {
  const [rows, setRows] = useState<SessionRow[] | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    apiFetch<SessionRow[]>(`/api/v1/auth/sessions?portal=${portal}`)
      .then((d) => {
        if (!cancelled) setRows(d);
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [portal, reloadKey]);

  async function revoke(id: string) {
    await ensureCsrf();
    await apiFetch(`/api/v1/auth/sessions/${id}?portal=${portal}`, { method: "DELETE" });
    setReloadKey((k) => k + 1);
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><MonitorSmartphone className="h-4 w-4 text-primary" /> نشست‌ها و دستگاه‌ها</CardTitle>
        <CardDescription>نشست‌های فعال این پرتال. هر نشست را می‌توانید باطل کنید.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        {rows === null && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
        {rows?.length === 0 && <p className="text-sm text-muted-foreground">نشست فعالی وجود ندارد.</p>}
        {rows?.map((s) => (
          <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border p-3 text-sm">
            <div className="min-w-0">
              <p className="font-medium">
                {s.current ? "این دستگاه (نشست فعلی)" : "دستگاه دیگر"}
                {s.current && <Badge className="ms-2 bg-primary/10 text-primary">فعال</Badge>}
              </p>
              <p className="truncate text-xs text-muted-foreground ltr-iso">{s.userAgent}</p>
              <p className="text-xs text-muted-foreground ltr-iso">IP: {s.ip}</p>
              <p className="text-xs text-muted-foreground">آخرین فعالیت: {formatJalali(s.lastSeenAt, { withTime: true })}</p>
            </div>
            {!s.current && (
              <Button variant="outline" size="sm" className="text-destructive" onClick={() => revoke(s.id)}>
                <LogOut className="h-4 w-4" /> باطل کردن
              </Button>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function LoginHistoryCard({ portal }: { portal: string }) {
  const [rows, setRows] = useState<HistoryRow[] | null>(null);
  useEffect(() => {
    apiFetch<HistoryRow[]>(`/api/v1/auth/login-history?portal=${portal}`)
      .then(setRows)
      .catch(() => setRows([]));
  }, [portal]);

  const REASON_FA: Record<string, string> = {
    ok: "موفق", bad_password: "رمز نادرست", unknown_account: "حساب ناشناس",
    locked: "حساب قفل", locked_out_now: "قفل شد", disabled: "غیرفعال",
    mfa_failed: "کد دومرحله‌ای نادرست", mfa_required: "کد دومرحله‌ای لازم است",
    no_membership: "بدون عضویت سازمانی", membership_suspended: "عضویت معلق",
    membership_ended: "عضویت خاتمه‌یافته", bad_identity_format: "قالب نادرست",
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><History className="h-4 w-4 text-primary" /> سجل ورود</CardTitle>
        <CardDescription>۵۰ تلاش اخیر ورود به این پرتال.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-1.5">
        {rows === null && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
        {rows?.length === 0 && <p className="text-sm text-muted-foreground">سجلی وجود ندارد.</p>}
        {rows?.map((h) => (
          <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-2 text-xs">
            <span>{formatJalali(h.createdAt, { withTime: true })}</span>
            <span className="ltr-iso">{h.ip}</span>
            <span>{h.portal === "office" ? "پنل سازمانی" : "پرتال عمومی"}</span>
            <Badge variant={h.success ? "default" : "destructive"} className={h.success ? "bg-state-success/10 text-state-success" : ""}>
              {h.success ? "موفق" : (REASON_FA[h.reason ?? ""] ?? h.reason ?? "ناموفق")}
            </Badge>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
