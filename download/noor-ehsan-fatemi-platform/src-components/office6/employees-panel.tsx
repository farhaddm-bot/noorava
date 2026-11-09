"use client";

/**
 * Employees console (STAGE 6 §2) — HR master records. Salary is P3: shown only
 * to `employee.salary.view` holders, otherwise masked with a log-entry note.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";
import { formatMoney } from "@/lib/money";

interface Row {
  id: string; employmentType: string; status: string;
  user: { displayNameFa: string; email: string | null };
  person: { firstName: string; lastName: string };
  position?: { titleFa: string } | null;
  department?: { nameFa: string } | null;
  location?: { nameFa: string } | null;
  manager?: { user: { displayNameFa: string } } | null;
}

const TYPE_FA: Record<string, string> = { full_time: "تمام‌وقت", part_time: "نیمه‌وقت", contract: "قراردادی", volunteer: "داوطلب" };
const STATUS_FA: Record<string, string> = { probation: "آزمایشی", active: "شاغل", on_leave: "مرخصی", suspended: "تعلیق", terminated: "خاتمه‌یافته", resigned: "استعفا" };

export function EmployeesPanel({ canManage }: { canManage: boolean }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState({ userId: "", employmentType: "full_time", hiredAt: "", baseSalaryToman: "" });

  const load = useCallback(() => {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    apiFetch<Row[]>(`/api/v1/office/hr/employees?${params}`).then((d) => setRows(d ?? [])).catch(() => setRows([]));
  }, [q, status]);
  useEffect(load, [load]);

  const create = async () => {
    setBusy(true); setMsg("");
    try {
      await apiFetch("/api/v1/office/hr/employees", {
        method: "POST",
        body: {
          userId: form.userId,
          employmentType: form.employmentType,
          hiredAt: form.hiredAt || undefined,
          baseSalaryToman: form.baseSalaryToman ? Number(form.baseSalaryToman) : undefined,
          status: "active",
        },
      });
      setMsg("پروندهٔ پرسنلی ایجاد شد.");
      setForm({ userId: "", employmentType: "full_time", hiredAt: "", baseSalaryToman: "" });
      load();
    } catch (e) {
      setMsg(e instanceof ApiClientError ? e.userMessage : "خطا");
    } finally { setBusy(false); }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input placeholder="جستجو…" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-56" />
        <select className="rounded-md border bg-background px-2 py-2 text-xs" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">همهٔ وضعیت‌ها</option>
          {Object.entries(STATUS_FA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      {msg && <p className="rounded-lg bg-muted px-3 py-2 text-xs">{msg}</p>}

      <Card>
        <CardHeader><CardTitle className="text-sm">کارکنان</CardTitle></CardHeader>
        <CardContent>
          <table className="w-full text-right text-xs">
            <thead><tr className="text-muted-foreground"><th className="py-1">نام</th><th>پست</th><th>واحد</th><th>نوع اشتغال</th><th>وضعیت</th><th>مدیر</th><th></th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="py-1.5 font-bold">{r.user.displayNameFa}</td>
                  <td>{r.position?.titleFa ?? "—"}</td>
                  <td>{r.department?.nameFa ?? "—"}</td>
                  <td>{TYPE_FA[r.employmentType] ?? r.employmentType}</td>
                  <td><Badge variant={r.status === "active" ? "default" : "secondary"}>{STATUS_FA[r.status] ?? r.status}</Badge></td>
                  <td>{r.manager?.user.displayNameFa ?? "—"}</td>
                  <td><Link href={`/office/employees/${r.id}`} className="font-bold text-primary underline-offset-4 hover:underline">جزئیات</Link></td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={7} className="py-3 text-muted-foreground">پرونده‌ای یافت نشد.</td></tr>}
            </tbody>
          </table>
        </CardContent>
      </Card>

      {canManage && (
        <Card>
          <CardHeader><CardTitle className="text-sm">ایجاد پروندهٔ پرسنلی برای کاربر سازمانی</CardTitle></CardHeader>
          <CardContent className="grid gap-2 md:grid-cols-5">
            <Input placeholder="شناسهٔ کاربر (userId)" value={form.userId} onChange={(e) => setForm({ ...form, userId: e.target.value })} className="md:col-span-2" />
            <select className="rounded-md border bg-background px-2 py-2 text-xs" value={form.employmentType} onChange={(e) => setForm({ ...form, employmentType: e.target.value })}>
              {Object.entries(TYPE_FA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <Input type="date" value={form.hiredAt} onChange={(e) => setForm({ ...form, hiredAt: e.target.value })} />
            <Input placeholder="حقوق پایه (تومان — P3)" type="number" value={form.baseSalaryToman} onChange={(e) => setForm({ ...form, baseSalaryToman: e.target.value })} />
            <div className="md:col-span-5">
              <Button disabled={busy || !form.userId} onClick={create}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "ثبت پرونده"}
              </Button>
              <p className="mt-2 text-[10px] text-muted-foreground">
                حقوق و مدارک منابع انسانی دادهٔ طبقهٔ P3 هستند؛ نمایش فقط برای دارندگان مجوز «مشاهدهٔ دادهٔ حساس پرسنلی» و هر مشاهده در سجل حسابرسی ثبت می‌شود.
              </p>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export function SalaryCell({ salaryToman, masked }: { salaryToman: number | null; masked: boolean }) {
  if (salaryToman == null && !masked) return <span className="text-muted-foreground">—</span>;
  if (masked) return <span className="text-muted-foreground">•••• (محدود)</span>;
  return <span className="ltr-iso">{formatMoney(salaryToman)}</span>;
}
