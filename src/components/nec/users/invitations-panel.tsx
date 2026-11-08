"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, ensureCsrf, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Loader2, MailPlus, Copy, Ban } from "lucide-react";
import { formatJalali } from "@/lib/jalali";

interface InvitationRow {
  id: string;
  email: string;
  displayNameFa: string;
  departmentNameFa: string | null;
  status: string;
  expiresAt: string;
  createdAt: string;
  invitedBy: string;
  roles: Array<{ code: string; nameFa: string }>;
}

interface RoleRow { id: string; code: string; nameFa: string; portal: string }
interface DeptRow { id: string; code: string; nameFa: string }

const STATUS_FA: Record<string, string> = {
  pending: "در انتظار پذیرش", accepted: "پذیرفته‌شده", revoked: "لغوشده", expired: "منقضی",
};

export function InvitationsPanel() {
  const [rows, setRows] = useState<InvitationRow[] | null>(null);
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [depts, setDepts] = useState<DeptRow[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [dept, setDept] = useState("none");
  const [form, setForm] = useState({ email: "", displayNameFa: "", phone: "" });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdLink, setCreatedLink] = useState<string | null>(null);

  const load = useCallback(async () => {
    setRows(await apiFetch<InvitationRow[]>("/api/v1/office/invitations"));
  }, []);
  useEffect(() => {
    load().catch(() => setRows([]));
    apiFetch<RoleRow[]>("/api/v1/office/roles").then((rs) => setRoles(rs.filter((r) => r.portal === "office"))).catch(() => undefined);
    apiFetch<DeptRow[]>("/api/v1/office/departments").then(setDepts).catch(() => undefined);
  }, [load]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);
    setCreatedLink(null);
    try {
      await ensureCsrf();
      const res = await apiFetch<{ inviteUrl: string }>("/api/v1/office/invitations", {
        method: "POST",
        body: { ...form, phone: form.phone || undefined, departmentId: dept === "none" ? undefined : dept, roleIds: picked },
      });
      setCreatedLink(res.inviteUrl);
      setForm({ email: "", displayNameFa: "", phone: "" });
      setPicked([]);
      load();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.userMessage : "خطای غیرمنتظره.");
    } finally {
      setPending(false);
    }
  }

  async function revoke(id: string) {
    await ensureCsrf();
    await apiFetch(`/api/v1/office/invitations/${id}/revoke`, { method: "POST" });
    load();
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">دعوت کارمند جدید</CardTitle>
          <CardDescription>
            پیوند دعوت‌نامه فقط یک‌بار نمایش داده می‌شود — آن را از راه مطمئن در اختیار کارمند بگذارید.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {error && (
            <Alert variant="destructive" className="mb-4">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          {createdLink && (
            <Alert className="mb-4 border-state-success/40">
              <AlertDescription>
                <span className="font-bold">پیوند دعوت‌نامه (فقط این یک‌بار):</span>
                <div className="mt-1 flex items-center gap-2">
                  <code className="ltr-iso flex-1 truncate rounded-lg bg-muted p-2 text-xs">{createdLink}</code>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      navigator.clipboard.writeText(window.location.origin + createdLink).catch(() => undefined);
                    }}
                  >
                    <Copy className="h-4 w-4" /> کپی
                  </Button>
                </div>
              </AlertDescription>
            </Alert>
          )}
          <form onSubmit={submit} className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="inv-name">نام و نام خانوادگی</Label>
              <Input id="inv-name" required value={form.displayNameFa} onChange={(e) => setForm((f) => ({ ...f, displayNameFa: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inv-email">ایمیل سازمانی</Label>
              <Input id="inv-email" dir="ltr" className="text-left" type="email" required value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inv-phone">موبایل (اختیاری)</Label>
              <Input id="inv-phone" dir="ltr" className="text-left" placeholder="09xxxxxxxxx" value={form.phone} onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="inv-dept">واحد سازمانی</Label>
              <Select value={dept} onValueChange={setDept}>
                <SelectTrigger id="inv-dept"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">بدون واحد</SelectItem>
                  {depts.map((d) => (
                    <SelectItem key={d.id} value={d.id}>{d.nameFa}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label>نقش‌ها (حداقل یک نقش سازمانی)</Label>
              <div className="flex max-h-32 flex-wrap gap-2 overflow-y-auto rounded-xl border p-2">
                {roles.map((r) => (
                  <Label key={r.id} className="flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-xs hover:bg-muted/40">
                    <Checkbox
                      checked={picked.includes(r.id)}
                      onCheckedChange={(v) => setPicked((p) => (v ? [...p, r.id] : p.filter((x) => x !== r.id)))}
                    />
                    {r.nameFa}
                  </Label>
                ))}
              </div>
            </div>
            <div className="sm:col-span-3">
              <Button type="submit" disabled={pending || picked.length === 0}>
                {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <MailPlus className="h-4 w-4" />}
                صدور دعوت‌نامه
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">دعوت‌نامه‌های اخیر</CardTitle>
        </CardHeader>
        <CardContent className="space-y-2">
          {rows === null && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
          {rows?.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">دعوت‌نامه‌ای صادر نشده است.</p>}
          {rows?.map((i) => (
            <div key={i.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm">
              <div>
                <p className="font-bold">{i.displayNameFa}</p>
                <p className="text-xs text-muted-foreground ltr-iso">{i.email}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {i.roles.map((r) => r.nameFa).join("، ")}{i.departmentNameFa ? ` · ${i.departmentNameFa}` : ""}
                </p>
              </div>
              <div className="text-xs text-muted-foreground">
                <Badge className={
                  i.status === "pending" ? "bg-state-warning/10 text-state-warning" : i.status === "accepted" ? "bg-state-success/10 text-state-success" : "bg-muted text-muted-foreground"
                }>
                  {STATUS_FA[i.status] ?? i.status}
                </Badge>
                <p className="mt-1">انقضا: {formatJalali(i.expiresAt)}</p>
                <p>صادرکننده: {i.invitedBy}</p>
              </div>
              {i.status === "pending" && (
                <Button size="sm" variant="outline" className="text-destructive" onClick={() => revoke(i.id)}>
                  <Ban className="h-4 w-4" /> لغو
                </Button>
              )}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
