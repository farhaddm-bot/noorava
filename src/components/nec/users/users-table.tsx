"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { apiFetch } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Loader2, Search, UserPlus } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";

interface UserRow {
  id: string;
  displayNameFa: string;
  email: string | null;
  phone: string | null;
  status: string;
  mfaEnabled: boolean;
  lastLoginAt: string | null;
  employeeNo: string | null;
  departmentNameFa: string | null;
  membershipStatus: string | null;
  roles: Array<{ id: string; code: string; nameFa: string; portal: string }>;
}

const STATUS_FA: Record<string, string> = { active: "فعال", locked: "قفل/معلق", disabled: "غیرفعال" };
const STATUS_CLASS: Record<string, string> = {
  active: "bg-state-success/10 text-state-success",
  locked: "bg-state-warning/10 text-state-warning",
  disabled: "bg-destructive/10 text-destructive",
};

export function UsersTable({ canManage }: { canManage: boolean }) {
  const [rows, setRows] = useState<UserRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<string>("all");
  const pageSize = 20;

  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (q.trim()) params.set("q", q.trim());
    if (status !== "all") params.set("status", status);
    apiFetch<UserRow[]>(`/api/v1/office/users?${params.toString()}`)
      .then((data) => {
        if (!cancelled) setRows(data);
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [page, q, status, reloadKey]);

  // fetch total separately (meta.total)
  useEffect(() => {
    const params = new URLSearchParams({ page: "1", pageSize: "5" });
    if (q.trim()) params.set("q", q.trim());
    if (status !== "all") params.set("status", status);
    fetch(`/api/v1/office/users?${params.toString()}`, { credentials: "same-origin", cache: "no-store" })
      .then((r) => r.json())
      .then((j) => setTotal(j?.meta?.total ?? 0))
      .catch(() => setTotal(0));
  }, [q, status, page]);

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <div className="relative min-w-52 flex-1">
            <Search className="absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="جستجوی نام، ایمیل یا موبایل…"
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(1);
              }}
              className="ps-9"
            />
          </div>
          <Select
            value={status}
            onValueChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
          >
            <SelectTrigger className="w-40">
              <SelectValue placeholder="همه وضعیت‌ها" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه وضعیت‌ها</SelectItem>
              <SelectItem value="active">فعال</SelectItem>
              <SelectItem value="locked">قفل/معلق</SelectItem>
              <SelectItem value="disabled">غیرفعال</SelectItem>
            </SelectContent>
          </Select>
          {canManage && (
            <Button asChild>
              <Link href="/office/users/new">
                <UserPlus className="h-4 w-4" /> کاربر جدید
              </Link>
            </Button>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {rows === null ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : rows.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">
              کاربری یافت نشد. می‌توانید از «کاربر جدید» یا «دعوت‌نامه‌های کارکنان» استفاده کنید.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b bg-muted/50 text-muted-foreground">
                    <th className="px-4 py-3 text-start font-medium">کاربر</th>
                    <th className="px-4 py-3 text-start font-medium">عضویت</th>
                    <th className="px-4 py-3 text-start font-medium">نقش‌ها</th>
                    <th className="px-4 py-3 text-start font-medium">وضعیت</th>
                    <th className="px-4 py-3 text-start font-medium">آخرین ورود</th>
                    <th className="px-4 py-3 text-start font-medium"></th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((u) => (
                    <tr key={u.id} className="border-b last:border-0 hover:bg-muted/30">
                      <td className="px-4 py-3">
                        <p className="font-bold">{u.displayNameFa}</p>
                        <p className="text-xs text-muted-foreground ltr-iso">{u.email ?? u.phone ?? "—"}</p>
                      </td>
                      <td className="px-4 py-3">
                        {u.employeeNo ? (
                          <>
                            <p className="ltr-iso text-xs">{u.employeeNo}</p>
                            <p className="text-xs text-muted-foreground">{u.departmentNameFa ?? "بدون واحد"}</p>
                          </>
                        ) : (
                          <span className="text-xs text-muted-foreground">حساب عمومی</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex max-w-64 flex-wrap gap-1">
                          {u.roles.slice(0, 3).map((r) => (
                            <Badge key={r.id} variant="secondary" className="text-[10px] font-normal">
                              {r.nameFa}
                            </Badge>
                          ))}
                          {u.roles.length > 3 && (
                            <Badge variant="outline" className="text-[10px]">+{toFaDigits(u.roles.length - 3)}</Badge>
                          )}
                          {u.roles.length === 0 && <span className="text-xs text-muted-foreground">—</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <Badge className={STATUS_CLASS[u.status] ?? ""}>{STATUS_FA[u.status] ?? u.status}</Badge>
                        {u.mfaEnabled && <Badge variant="outline" className="ms-1 text-[10px]">2FA</Badge>}
                      </td>
                      <td className="px-4 py-3 text-xs text-muted-foreground">
                        {u.lastLoginAt ? formatJalali(u.lastLoginAt, { withTime: true }) : "—"}
                      </td>
                      <td className="px-4 py-3">
                        <Button asChild variant="ghost" size="sm">
                          <Link href={`/office/users/${u.id}`}>جزئیات</Link>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Pagination */}
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>مجموع: {toFaDigits(total.toLocaleString("en-US"))} کاربر</span>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            قبلی
          </Button>
          <span className="ltr-iso">صفحه {toFaDigits(page)}</span>
          <Button
            variant="outline"
            size="sm"
            disabled={page * pageSize >= total}
            onClick={() => setPage((p) => p + 1)}
          >
            بعدی
          </Button>
        </div>
      </div>
    </div>
  );
}
