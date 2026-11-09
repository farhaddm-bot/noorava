"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, ensureCsrf, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Label } from "@/components/ui/label";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Loader2, ShieldCheck, UserRoundCog, MonitorSmartphone, History, Ban, CheckCircle2, PauseCircle } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";

interface Detail {
  id: string;
  displayNameFa: string;
  email: string | null;
  phone: string | null;
  status: string;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  employeeNo: string | null;
  departmentId: string | null;
  departmentNameFa: string | null;
  membershipStatus: string | null;
  roles: Array<{ id: string; code: string; nameFa: string; portal: string; scopeType: string }>;
  effectivePermissions: string[];
  sessions: Array<{ id: string; portal: string; ip: string; userAgent: string; createdAt: string; lastSeenAt: string }>;
  loginHistory: Array<{ id: string; portal: string; success: boolean; reason: string | null; ip: string; createdAt: string }>;
}

interface RoleRow { id: string; code: string; nameFa: string; portal: string; permissionCount: number }
interface DeptRow { id: string; code: string; nameFa: string }

const STATUS_FA: Record<string, string> = { active: "فعال", locked: "قفل/معلق", disabled: "غیرفعال" };

export function UserDetailPanel({ userId, canManage }: { userId: string; canManage: boolean }) {
  const router = useRouter();
  const [d, setD] = useState<Detail | null>(null);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [depts, setDepts] = useState<DeptRow[]>([]);
  const [assignRoleId, setAssignRoleId] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    setD(await apiFetch<Detail>(`/api/v1/office/users/${userId}`));
  }, [userId]);
  useEffect(() => {
    load().catch(() => setD(null));
    apiFetch<RoleRow[]>("/api/v1/office/roles").then(setRoles).catch(() => undefined);
    apiFetch<DeptRow[]>("/api/v1/office/departments").then(setDepts).catch(() => undefined);
  }, [load]);

  async function act(fn: () => Promise<unknown>, okText: string) {
    setPending(true);
    setMsg(null);
    try {
      await ensureCsrf();
      await fn();
      setMsg({ kind: "ok", text: okText });
      await load();
      router.refresh();
    } catch (err) {
      setMsg({ kind: "err", text: err instanceof ApiClientError ? err.userMessage : "خطای غیرمنتظره." });
    } finally {
      setPending(false);
    }
  }

  if (!d) {
    return (
      <div className="flex justify-center py-20">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const officeRoles = roles.filter((r) => r.portal === "office");
  const heldRoleIds = new Set(d.roles.map((r) => r.id));

  return (
    <div className="space-y-6">
      {msg && (
        <Alert variant={msg.kind === "ok" ? "default" : "destructive"} className={msg.kind === "ok" ? "border-state-success/40" : ""}>
          <AlertDescription>{msg.text}</AlertDescription>
        </Alert>
      )}

      {/* Header */}
      <Card>
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <h1 className="text-lg font-extrabold">{d.displayNameFa}</h1>
            <p className="text-sm text-muted-foreground ltr-iso">
              {d.email ?? d.phone ?? "—"}
              {d.employeeNo ? ` · ${d.employeeNo}` : ""}
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
              <Badge className={d.status === "active" ? "bg-state-success/10 text-state-success" : d.status === "locked" ? "bg-state-warning/10 text-state-warning" : "bg-destructive/10 text-destructive"}>
                {STATUS_FA[d.status] ?? d.status}
              </Badge>
              {d.mfaEnabled && <Badge variant="outline">ورود دومرحله‌ای فعال</Badge>}
              {d.departmentNameFa && <Badge variant="secondary" className="font-normal">{d.departmentNameFa}</Badge>}
              {d.membershipStatus && <Badge variant="outline" className="font-normal">عضویت: {d.membershipStatus === "active" ? "فعال" : d.membershipStatus}</Badge>}
            </div>
          </div>
          {canManage && (
            <div className="flex flex-wrap gap-2">
              {d.status !== "active" && (
                <Button size="sm" variant="outline" className="text-state-success" disabled={pending} onClick={() => act(() => apiFetch(`/api/v1/office/users/${d.id}`, { method: "PATCH", body: { action: "activate" } }), "کاربر فعال شد.")}>
                  <CheckCircle2 className="h-4 w-4" /> فعال‌سازی
                </Button>
              )}
              {d.status === "active" && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button size="sm" variant="outline" className="text-state-warning" disabled={pending}>
                      <PauseCircle className="h-4 w-4" /> تعلیق
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>تعلیق دسترسی کاربر</AlertDialogTitle>
                      <AlertDialogDescription>
                        همه نشست‌های فعال کاربر بلافاصله باطل می‌شود و ورود او مسدود می‌شود. آخرین مدیر ارشد سیستم قابل تعلیق نیست.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>انصراف</AlertDialogCancel>
                      <AlertDialogAction onClick={() => act(() => apiFetch(`/api/v1/office/users/${d.id}`, { method: "PATCH", body: { action: "suspend" } }), "کاربر معلق شد.")}>
                        تایید تعلیق
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
              {d.status !== "disabled" && (
                <AlertDialog>
                  <AlertDialogTrigger asChild>
                    <Button size="sm" variant="outline" className="text-destructive" disabled={pending}>
                      <Ban className="h-4 w-4" /> غیرفعال‌سازی
                    </Button>
                  </AlertDialogTrigger>
                  <AlertDialogContent>
                    <AlertDialogHeader>
                      <AlertDialogTitle>غیرفعال‌سازی حساب</AlertDialogTitle>
                      <AlertDialogDescription>
                        حساب غیرفعال قابل بازگشت است (فعال‌سازی مجدد)، اما تمام نشست‌ها بسته می‌شود. آخرین مدیر ارشد سیستم قابل غیرفعال‌سازی نیست.
                      </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                      <AlertDialogCancel>انصراف</AlertDialogCancel>
                      <AlertDialogAction onClick={() => act(() => apiFetch(`/api/v1/office/users/${d.id}`, { method: "PATCH", body: { action: "deactivate" } }), "کاربر غیرفعال شد.")}>
                        تایید
                      </AlertDialogAction>
                    </AlertDialogFooter>
                  </AlertDialogContent>
                </AlertDialog>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Roles */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><UserRoundCog className="h-4 w-4 text-primary" /> نقش‌های فعال</CardTitle>
            <CardDescription>لغو نقش داخلی، نشست‌های سازمانی کاربر را نیز باطل می‌کند.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {d.roles.length === 0 && <p className="text-sm text-muted-foreground">نقشی اختصاص نیافته است.</p>}
            {d.roles.map((r) => (
              <div key={r.id} className="flex items-center justify-between rounded-xl border px-3 py-2 text-sm">
                <div>
                  <p className="font-medium">{r.nameFa} <span className="text-[10px] text-muted-foreground ltr-iso">{r.code}</span></p>
                  <p className="text-xs text-muted-foreground">
                    {r.portal === "office" ? "پنل سازمانی" : "پرتال عمومی"} · دامنه: {r.scopeType}
                  </p>
                </div>
                {canManage && (
                  <Button
                    size="sm"
                    variant="ghost"
                    className="text-destructive"
                    disabled={pending}
                    onClick={() => act(() => apiFetch(`/api/v1/office/users/${d.id}/roles`, { method: "DELETE", body: { roleId: r.id } }), "نقش لغو شد.")}
                  >
                    لغو
                  </Button>
                )}
              </div>
            ))}
            {canManage && (
              <div className="flex gap-2 border-t pt-3">
                <Select value={assignRoleId} onValueChange={setAssignRoleId}>
                  <SelectTrigger className="flex-1">
                    <SelectValue placeholder="انتخاب نقش برای افزودن…" />
                  </SelectTrigger>
                  <SelectContent>
                    {officeRoles.filter((r) => !heldRoleIds.has(r.id)).map((r) => (
                      <SelectItem key={r.id} value={r.id}>
                        {r.nameFa} <span className="ltr-iso text-[10px]">({r.code})</span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button size="sm" disabled={pending || !assignRoleId} onClick={() => act(() => apiFetch(`/api/v1/office/users/${d.id}/roles`, { method: "POST", body: { roleId: assignRoleId, scopeType: "global" } }), "نقش اختصاص یافت.")}>
                  افزودن
                </Button>
              </div>
            )}
            {/* Department assignment */}
            {canManage && d.employeeNo && (
              <div className="flex items-center gap-2 border-t pt-3">
                <Label className="text-xs text-muted-foreground">واحد سازمانی:</Label>
                <Select
                  value={d.departmentId ?? "none"}
                  onValueChange={(v) => act(
                    () => apiFetch(`/api/v1/office/users/${d.id}`, { method: "PATCH", body: { departmentId: v === "none" ? null : v } }),
                    "واحد سازمانی به‌روزرسانی شد.",
                  )}
                >
                  <SelectTrigger className="w-52">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">بدون واحد</SelectItem>
                    {depts.map((x) => (
                      <SelectItem key={x.id} value={x.id}>{x.nameFa}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Effective permissions */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="h-4 w-4 text-primary" /> مجوزهای مؤثر</CardTitle>
            <CardDescription>
              مجموعه مجوزهای ناشی از نقش‌ها در پرتال سازمانی — {toFaDigits(d.effectivePermissions.length)} مجوز
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex max-h-72 flex-wrap gap-1.5 overflow-y-auto rounded-xl bg-muted/40 p-3">
              {d.effectivePermissions.map((p) => (
                <code key={p} className="ltr-iso rounded-md bg-card px-1.5 py-0.5 text-[11px] shadow-sm">{p}</code>
              ))}
              {d.effectivePermissions.length === 0 && (
                <span className="text-xs text-muted-foreground">هیچ مجوزی (نقش عمومی یا بدون نقش)</span>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Sessions */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><MonitorSmartphone className="h-4 w-4 text-primary" /> نشست‌های فعال</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {d.sessions.length === 0 && <p className="text-sm text-muted-foreground">نشست فعالی ندارد.</p>}
            {d.sessions.map((s) => (
              <div key={s.id} className="rounded-xl border px-3 py-2 text-xs">
                <div className="flex items-center justify-between">
                  <Badge variant="outline" className="font-normal">{s.portal === "office" ? "پنل سازمانی" : "پرتال عمومی"}</Badge>
                  {canManage && (
                    <Button size="sm" variant="ghost" className="h-6 text-destructive" disabled={pending}
                      onClick={() => act(() => apiFetch(`/api/v1/auth/sessions/${s.id}?portal=${s.portal}`, { method: "DELETE" }), "نشست باطل شد.")}>
                      باطل کردن
                    </Button>
                  )}
                </div>
                <p className="mt-1 text-muted-foreground ltr-iso">{s.userAgent}</p>
                <p className="text-muted-foreground ltr-iso">IP: {s.ip} · {formatJalali(s.lastSeenAt, { withTime: true })}</p>
              </div>
            ))}
          </CardContent>
        </Card>

        {/* Login history */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><History className="h-4 w-4 text-primary" /> سجل ورود</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1">
            {d.loginHistory.length === 0 && <p className="text-sm text-muted-foreground">سجلی ندارد.</p>}
            {d.loginHistory.map((h) => (
              <div key={h.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-3 py-1.5 text-xs">
                <span>{formatJalali(h.createdAt, { withTime: true })}</span>
                <span className="text-muted-foreground ltr-iso">{h.ip}</span>
                <span className="text-muted-foreground">{h.portal === "office" ? "سازمانی" : "عمومی"}</span>
                <Badge variant={h.success ? "default" : "destructive"} className={h.success ? "bg-state-success/10 text-state-success" : ""}>
                  {h.success ? "موفق" : h.reason ?? "ناموفق"}
                </Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      {canManage && (
        <p className="text-xs text-muted-foreground">
          همه تغییرات این صفحه با شناسه درخواست، IP و مقادیر پیش/پس در سجل حسابرسی ثبت می‌شود.
        </p>
      )}
    </div>
  );
}
