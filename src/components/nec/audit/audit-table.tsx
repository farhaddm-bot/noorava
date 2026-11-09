"use client";

import { Fragment, useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Loader2 } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";

interface AuditRow {
  id: string;
  action: string;
  entityType: string;
  entityId: string | null;
  success: boolean;
  actorNameFa: string;
  roleSnapshot: string | null;
  requestId: string | null;
  ip: string | null;
  before: string | null;
  after: string | null;
  at: string;
}

export function AuditTable() {
  const [rows, setRows] = useState<AuditRow[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [action, setAction] = useState("");
  const [success, setSuccess] = useState("all");
  const [expanded, setExpanded] = useState<string | null>(null);
  const pageSize = 25;

  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ page: String(page), pageSize: String(pageSize) });
    if (action.trim()) params.set("action", action.trim());
    if (success !== "all") params.set("success", success);
    Promise.all([
      apiFetch<AuditRow[]>(`/api/v1/office/audit-logs?${params.toString()}`),
      fetch(`/api/v1/office/audit-logs?${params.toString()}`, { credentials: "same-origin", cache: "no-store" })
        .then((r) => r.json())
        .then((j) => (j?.meta?.total ?? 0) as number)
        .catch(() => 0),
    ])
      .then(([data, count]) => {
        if (!cancelled) {
          setRows(data);
          setTotal(count);
        }
      })
      .catch(() => {
        if (!cancelled) setRows([]);
      });
    return () => {
      cancelled = true;
    };
  }, [page, action, success, reloadKey]);

  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="flex flex-wrap items-center gap-3 p-4">
          <Input
            placeholder="صافی عملیات (مثلاً auth.login یا user.role)"
            value={action}
            onChange={(e) => {
              setAction(e.target.value);
              setPage(1);
            }}
            className="min-w-56 flex-1"
            dir="ltr"
          />
          <Select value={success} onValueChange={(v) => { setSuccess(v); setPage(1); }}>
            <SelectTrigger className="w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">همه نتایج</SelectItem>
              <SelectItem value="true">موفق</SelectItem>
              <SelectItem value="false">ناموفق/ردشده</SelectItem>
            </SelectContent>
          </Select>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="p-0">
          {rows === null ? (
            <div className="flex justify-center py-16">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : rows.length === 0 ? (
            <div className="py-16 text-center text-sm text-muted-foreground">رویدادی با این صافی‌ها یافت نشد.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead>
                  <tr className="border-b bg-muted/50 text-muted-foreground">
                    <th className="px-4 py-3 text-start font-medium">زمان</th>
                    <th className="px-4 py-3 text-start font-medium">عملیات</th>
                    <th className="px-4 py-3 text-start font-medium">عامل</th>
                    <th className="px-4 py-3 text-start font-medium">منبع</th>
                    <th className="px-4 py-3 text-start font-medium">نتیجه</th>
                    <th className="px-4 py-3 text-start font-medium">جزئیات</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <Fragment key={r.id}>
                      <tr className="border-b last:border-0 hover:bg-muted/30">
                        <td className="whitespace-nowrap px-4 py-2.5 text-xs text-muted-foreground">
                          {formatJalali(r.at, { withTime: true })}
                        </td>
                        <td className="px-4 py-2.5">
                          <code className="ltr-iso rounded bg-muted px-1.5 py-0.5 text-[11px]">{r.action}</code>
                        </td>
                        <td className="px-4 py-2.5">{r.actorNameFa}</td>
                        <td className="px-4 py-2.5 text-xs text-muted-foreground ltr-iso">{r.entityType}</td>
                        <td className="px-4 py-2.5">
                          <Badge variant={r.success ? "default" : "destructive"} className={r.success ? "bg-state-success/10 text-state-success" : ""}>
                            {r.success ? "موفق" : "ناموفق"}
                          </Badge>
                        </td>
                        <td className="px-4 py-2.5">
                          <Button variant="ghost" size="sm" onClick={() => setExpanded(expanded === r.id ? null : r.id)}>
                            {expanded === r.id ? "بستن" : "نمایش"}
                          </Button>
                        </td>
                      </tr>
                      {expanded === r.id && (
                        <tr className="border-b bg-muted/20">
                          <td colSpan={6} className="px-4 py-3">
                            <div className="grid gap-2 text-xs md:grid-cols-2">
                              <p><span className="text-muted-foreground">شناسه رویداد: </span><code className="ltr-iso">{r.id}</code></p>
                              <p><span className="text-muted-foreground">شناسه منبع: </span><code className="ltr-iso">{r.entityId ?? "—"}</code></p>
                              <p><span className="text-muted-foreground">شناسه درخواست: </span><code className="ltr-iso">{r.requestId ?? "—"}</code></p>
                              <p><span className="text-muted-foreground">IP: </span><code className="ltr-iso">{r.ip ?? "—"}</code></p>
                              <p><span className="text-muted-foreground">نقش‌های عامل: </span><code className="ltr-iso">{r.roleSnapshot ?? "—"}</code></p>
                              {r.before && (
                                <p className="md:col-span-2">
                                  <span className="text-muted-foreground">پیش از تغییر: </span>
                                  <code className="ltr-iso block max-h-24 overflow-y-auto rounded bg-card p-2">{r.before}</code>
                                </p>
                              )}
                              {r.after && (
                                <p className="md:col-span-2">
                                  <span className="text-muted-foreground">پس از تغییر: </span>
                                  <code className="ltr-iso block max-h-24 overflow-y-auto rounded bg-card p-2">{r.after}</code>
                                </p>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>مجموع: {toFaDigits(total.toLocaleString("en-US"))} رویداد</span>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>قبلی</Button>
          <span className="ltr-iso">صفحه {toFaDigits(page)}</span>
          <Button variant="outline" size="sm" disabled={page * pageSize >= total} onClick={() => setPage((p) => p + 1)}>بعدی</Button>
        </div>
      </div>
    </div>
  );
}
