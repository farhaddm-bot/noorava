"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, ensureCsrf } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Loader2, CheckCheck } from "lucide-react";
import { formatJalali } from "@/lib/jalali";

interface Row {
  id: string;
  titleFa: string;
  bodyFa: string;
  link: string | null;
  readAt: string | null;
  sentAt: string;
}

/** In-app notification list + mark-read (shared by both portals). */
export function NotificationList({ portal }: { portal: "public" | "office" }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [pending, setPending] = useState(false);

  const load = useCallback(async () => {
    const data = await apiFetch<{ items: Row[]; unread: number }>(`/api/v1/notifications?portal=${portal}`);
    setRows(data.items);
  }, [portal]);
  useEffect(() => {
    load().catch(() => setRows([]));
  }, [load]);

  async function markAll() {
    setPending(true);
    try {
      await ensureCsrf();
      await apiFetch(`/api/v1/notifications?portal=${portal}`, { method: "PATCH", body: { all: true } });
      load();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={markAll} disabled={pending || !rows?.some((r) => !r.readAt)}>
          <CheckCheck className="h-4 w-4" /> خواندن همه
        </Button>
      </div>
      {rows === null && (
        <p className="flex justify-center py-8 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
        </p>
      )}
      {rows?.length === 0 && (
        <p className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">
          اعلانی وجود ندارد.
        </p>
      )}
      {rows?.map((n) => (
        <div
          key={n.id}
          className={`rounded-xl border bg-card p-4 ${!n.readAt ? "border-primary/40 shadow-sm" : ""}`}
        >
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-bold">
              {n.titleFa}
              {!n.readAt && (
                <Badge className="ms-2 bg-primary/10 text-primary hover:bg-primary/10">جدید</Badge>
              )}
            </h3>
            <span className="text-xs text-muted-foreground">{formatJalali(n.sentAt, { withTime: true })}</span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{n.bodyFa}</p>
          {n.link && (
            <a href={n.link} className="mt-2 inline-block text-sm text-primary hover:underline">
              مشاهده →
            </a>
          )}
        </div>
      ))}
    </div>
  );
}
