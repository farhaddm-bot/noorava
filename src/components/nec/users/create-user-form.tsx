"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, ensureCsrf, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Loader2, Save } from "lucide-react";

interface RoleRow { id: string; code: string; nameFa: string; portal: string }
interface DeptRow { id: string; code: string; nameFa: string }

/** Create an internal staff user (user.manage). */
export function CreateUserForm() {
  const router = useRouter();
  const [roles, setRoles] = useState<RoleRow[]>([]);
  const [depts, setDepts] = useState<DeptRow[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [dept, setDept] = useState<string>("none");
  const [form, setForm] = useState({ firstName: "", lastName: "", email: "", phone: "", password: "", employeeNo: "" });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<RoleRow[]>("/api/v1/office/roles").then((rs) => setRoles(rs.filter((r) => r.portal === "office"))).catch(() => undefined);
    apiFetch<DeptRow[]>("/api/v1/office/departments").then(setDepts).catch(() => undefined);
  }, []);

  function set<K extends keyof typeof form>(k: K, v: string) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      await ensureCsrf();
      await apiFetch("/api/v1/office/users", {
        method: "POST",
        body: {
          ...form,
          phone: form.phone || undefined,
          departmentId: dept === "none" ? undefined : dept,
          roleIds: picked,
        },
      });
      router.push("/office/users");
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiClientError ? err.userMessage : "خطای غیرمنتظره.");
    } finally {
      setPending(false);
    }
  }

  const officeRoles = roles;

  return (
    <form onSubmit={submit} className="space-y-6">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">اطلاعات هویتی</CardTitle>
          <CardDescription>حساب کارمند با عضویت سازمانی فعال ساخته می‌شود.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="firstName">نام</Label>
            <Input id="firstName" required minLength={2} value={form.firstName} onChange={(e) => set("firstName", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="lastName">نام خانوادگی</Label>
            <Input id="lastName" required minLength={2} value={form.lastName} onChange={(e) => set("lastName", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="email">ایمیل سازمانی</Label>
            <Input id="email" dir="ltr" className="text-left" type="email" required value={form.email} onChange={(e) => set("email", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="phone">موبایل (اختیاری)</Label>
            <Input id="phone" dir="ltr" className="text-left" placeholder="09xxxxxxxxx" value={form.phone} onChange={(e) => set("phone", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="employeeNo">شماره کارمندی (قالب EMP-0000)</Label>
            <Input id="employeeNo" dir="ltr" className="text-left" required placeholder="EMP-0012" value={form.employeeNo} onChange={(e) => set("employeeNo", e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="dept">واحد سازمانی</Label>
            <Select value={dept} onValueChange={setDept}>
              <SelectTrigger id="dept">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">بدون واحد</SelectItem>
                {depts.map((d) => (
                  <SelectItem key={d.id} value={d.id}>{d.nameFa}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="password">رمز عبور اولیه (کاربر در اولین ورود باید تغییر دهد)</Label>
            <Input id="password" type="password" required minLength={10} autoComplete="new-password" value={form.password} onChange={(e) => set("password", e.target.value)} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">نقش‌های سازمانی</CardTitle>
          <CardDescription>
            حداقل یک نقش داخلی. مجوزها از نقش‌ها مشتق می‌شود — نقش‌های پرتال عمومی از این مسیر داده نمی‌شود.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {officeRoles.map((r) => (
            <Label key={r.id} htmlFor={`role-${r.id}`} className="flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm hover:bg-muted/40">
              <Checkbox
                id={`role-${r.id}`}
                checked={picked.includes(r.id)}
                onCheckedChange={(v) => setPicked((p) => (v ? [...p, r.id] : p.filter((x) => x !== r.id)))}
              />
              <span className="font-medium">{r.nameFa}</span>
              <span className="ms-auto text-[10px] text-muted-foreground ltr-iso">{r.code}</span>
            </Label>
          ))}
        </CardContent>
      </Card>

      <div className="flex gap-3">
        <Button type="submit" disabled={pending || picked.length === 0}>
          {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          ایجاد کاربر سازمانی
        </Button>
        <Button type="button" variant="ghost" onClick={() => router.back()}>
          انصراف
        </Button>
      </div>
    </form>
  );
}
