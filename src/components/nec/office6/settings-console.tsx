"use client";

/**
 * System configuration console (STAGE 6 §8) — grouped protected settings.
 * Secrets are write-only: the API masks them on every read (D-032); entering a
 * new value replaces the stored secret but the old value is never shown.
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";
import { formatJalali } from "@/lib/jalali";

interface Setting {
  key: string; labelFa: string; type: string; isSecret: boolean; editable: boolean;
  descriptionFa?: string; value: unknown; configured: boolean; version: number | null; updatedAt: string | null;
}
interface Group { key: string; labelFa: string; settings: Setting[] }

export function SettingsConsole() {
  const [groups, setGroups] = useState<Group[] | null>(null); // null = loading
  const [loadError, setLoadError] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const load = useCallback(() => {
    setLoadError(false);
    apiFetch<Group[]>("/api/v1/office/settings")
      .then((d) => setGroups(d ?? []))
      .catch(() => {
        // S7-UX 3.2: a failed load used to render an infinite spinner.
        setLoadError(true);
        setGroups([]);
      });
  }, []);
  useEffect(load, [load]);

  const save = async (s: Setting) => {
    setBusy(true); setMsg("");
    let value: unknown = drafts[s.key];
    if (s.type === "number") value = Number(drafts[s.key]);
    else if (s.type === "boolean") value = drafts[s.key] === "true";
    else if (s.type === "json") {
      try { value = JSON.parse(drafts[s.key]); }
      catch { setMsg("مقدار JSON نامعتبر است."); setBusy(false); return; }
    } else value = drafts[s.key];
    try {
      await apiFetch("/api/v1/office/settings", { method: "PUT", body: { key: s.key, value } });
      setMsg(`«${s.labelFa}» ذخیره شد.`);
      setDrafts({ ...drafts, [s.key]: "" });
      load();
    } catch (e) {
      setMsg(e instanceof ApiClientError ? e.userMessage : "خطا");
    } finally { setBusy(false); }
  };

  if (groups === null) return <Loader2 className="h-5 w-5 animate-spin" />;
  if (loadError) {
    return (
      <div className="rounded-xl border border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
        خطا در بارگذاری تنظیمات.
        <button onClick={load} className="ms-3 rounded-lg border px-3 py-1 text-xs font-bold hover:bg-muted">تلاش دوباره</button>
      </div>
    );
  }
  if (groups.length === 0) {
    return <p className="rounded-xl border p-4 text-sm text-muted-foreground">تنظیماتی برای نمایش وجود ندارد.</p>;
  }

  return (
    <div className="space-y-4">
      {msg && <p className="rounded-lg bg-muted px-3 py-2 text-xs">{msg}</p>}
      {groups.map((g) => (
        <Card key={g.key}>
          <CardHeader><CardTitle className="text-sm">{g.labelFa}</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            {g.settings.map((s) => (
              <div key={s.key} className="rounded-lg border p-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">{s.labelFa}</span>
                  <span className="ltr-iso text-muted-foreground">{s.key}</span>
                  {s.isSecret && <Badge variant="destructive">محرمانه — فقط نوشتنی</Badge>}
                  {!s.editable && <Badge variant="outline">فقط نمایش</Badge>}
                  {s.updatedAt && <span className="text-muted-foreground">آخرین تغییر: {formatJalali(s.updatedAt)}</span>}
                </div>
                {s.descriptionFa && <p className="mt-1 text-muted-foreground">{s.descriptionFa}</p>}
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  {s.type === "boolean" ? (
                    <select className="rounded-md border bg-background px-2 py-1.5 text-xs" disabled={!s.editable}
                      value={drafts[s.key] ?? String(s.value === true)}
                      onChange={(e) => setDrafts({ ...drafts, [s.key]: e.target.value })}>
                      <option value="true">فعال</option><option value="false">غیرفعال</option>
                    </select>
                  ) : s.type === "json" ? (
                    <textarea className="min-h-20 w-full max-w-xl rounded-md border bg-background px-2 py-2 font-mono text-[11px] ltr-iso" disabled={!s.editable}
                      value={drafts[s.key] ?? JSON.stringify(s.value, null, 1)}
                      onChange={(e) => setDrafts({ ...drafts, [s.key]: e.target.value })} />
                  ) : (
                    <Input className="max-w-md" type={s.type === "number" ? "number" : s.isSecret ? "password" : "text"} disabled={!s.editable}
                      placeholder={s.isSecret ? (s.configured ? "مقدار ذخیره‌شده پوشانده شده — برای تغییر مقدار جدید وارد کنید" : "مقدار اولیه") : String(s.value ?? "")}
                      value={drafts[s.key] ?? ""}
                      onChange={(e) => setDrafts({ ...drafts, [s.key]: e.target.value })} />
                  )}
                  {s.editable && (
                    <Button size="sm" disabled={busy || drafts[s.key] === undefined || drafts[s.key] === ""}
                      onClick={() => save(s)}>ذخیره</Button>
                  )}
                  {s.isSecret && s.configured && <Badge variant="secondary">پیکربندی‌شده</Badge>}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      ))}
      <p className="text-[10px] leading-relaxed text-muted-foreground">
        مقادیر محرمانه پس از پیکربندی اولیه هرگز به‌صورت متن ساده نمایش داده نمی‌شوند؛ تغییر آن‌ها فقط با ثبت مقدار جدید ممکن است و هر تغییر با شمارهٔ نسخه در سجل حسابرسی ثبت می‌گردد.
      </p>
    </div>
  );
}
