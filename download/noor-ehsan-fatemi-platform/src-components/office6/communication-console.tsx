"use client";

/**
 * Communication console (STAGE 6 §6) — templates, internal announcements,
 * outbound message history/delivery status and own notification preferences.
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";
import { formatJalali } from "@/lib/jalali";

interface Template { id: string; code: string; channel: string; subjectPattern: string | null; bodyPattern: string; variablesJson: string; version: number; isActive: boolean }
interface Announcement { id: string; titleFa: string; bodyFa: string; audienceKind: string; audienceRef: string | null; pinned: boolean; status: string; publishedAt: string | null }
interface Message { id: string; channel: string; recipient: string; kind: string; status: string; priority: string; attempts: number; error: string | null; sentAt: string | null; createdAt: string }

type Tab = "templates" | "announcements" | "outbox" | "preferences";
const TABS: Array<{ key: Tab; label: string }> = [
  { key: "templates", label: "قالب‌های پیام" },
  { key: "announcements", label: "اطلاعیه‌های داخلی" },
  { key: "outbox", label: "تاریخچهٔ ارسال" },
  { key: "preferences", label: "ترجیحات من" },
];
const AUD_FA: Record<string, string> = { all: "همه", department: "واحد", role: "نقش" };
const STATUS_FA: Record<string, string> = { scheduled: "زمان‌بندی", queued: "در صف", sent: "ارسال‌شده", failed: "ناموفق" };

export function CommunicationConsole({ canTemplates, canAnnounce, canHistory }: { canTemplates: boolean; canAnnounce: boolean; canHistory: boolean }) {
  const [tab, setTab] = useState<Tab>("templates");
  const [templates, setTemplates] = useState<Template[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [prefs, setPrefs] = useState<Record<string, { in_app: boolean; email: boolean; sms: boolean }>>({});
  const [defaults, setDefaults] = useState<{ default?: Record<string, boolean>; overrides?: Record<string, Record<string, boolean>> }>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [tplForm, setTplForm] = useState({ code: "", channel: "sms", subjectPattern: "", bodyPattern: "" });
  const [annForm, setAnnForm] = useState({ titleFa: "", bodyFa: "", audienceKind: "all", audienceRef: "", pinned: false, publishNow: true });

  const load = useCallback(() => {
    if (canTemplates) apiFetch<Template[]>("/api/v1/office/communication/templates").then((d) => setTemplates(d ?? [])).catch(() => setTemplates([]));
    if (canAnnounce) apiFetch<Announcement[]>("/api/v1/office/communication/announcements").then((d) => setAnnouncements(d ?? [])).catch(() => setAnnouncements([]));
    if (canHistory) apiFetch<Message[]>("/api/v1/office/communication/messages?pageSize=50").then((d) => setMessages(d ?? [])).catch(() => setMessages([]));
    apiFetch<{ prefs: Record<string, { in_app: boolean; email: boolean; sms: boolean }>; defaults: { default?: Record<string, boolean>; overrides?: Record<string, Record<string, boolean>> } }>("/api/v1/office/communication/preferences")
      .then((d) => { setPrefs(d?.prefs ?? {}); setDefaults(d?.defaults ?? {}); }).catch(() => {});
  }, [canTemplates, canAnnounce, canHistory]);
  useEffect(load, [load]);

  const act = async (fn: () => Promise<unknown>, okMsg = "انجام شد.") => {
    setBusy(true); setMsg("");
    try { await fn(); setMsg(okMsg); load(); }
    catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  const eventKinds = Array.from(new Set([
    ...Object.keys(defaults.overrides ?? {}),
    ...Object.keys(prefs),
    "task.assigned", "announcement.published", "donation.success", "order.status",
  ]));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={`rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${tab === t.key ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:bg-muted/70"}`}>
            {t.label}
          </button>
        ))}
      </div>
      {msg && <p className="rounded-lg bg-muted px-3 py-2 text-xs">{msg}</p>}

      {tab === "templates" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle className="text-sm">قالب‌های پیام ({"{{متغیرها}}"})</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {templates.map((t) => (
                <div key={t.id} className="rounded-lg border p-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="ltr-iso font-bold">{t.code}</span>
                    <Badge variant="secondary">{t.channel}</Badge>
                    <Badge variant="outline">v{t.version}</Badge>
                    {!t.isActive && <Badge variant="destructive">غیرفعال</Badge>}
                  </div>
                  {t.subjectPattern && <p className="mt-1 text-muted-foreground">موضوع: {t.subjectPattern}</p>}
                  <p className="mt-1 whitespace-pre-line text-muted-foreground">{t.bodyPattern}</p>
                </div>
              ))}
              {templates.length === 0 && <p className="py-3 text-xs text-muted-foreground">قالبی ثبت نشده است.</p>}
            </CardContent>
          </Card>
          {canTemplates && (
            <Card>
              <CardHeader><CardTitle className="text-sm">قالب جدید/به‌روزرسانی</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                <Input placeholder="کد (donation.success.sms)" value={tplForm.code} onChange={(e) => setTplForm({ ...tplForm, code: e.target.value })} />
                <select className="w-full rounded-md border bg-background px-2 py-2 text-xs" value={tplForm.channel} onChange={(e) => setTplForm({ ...tplForm, channel: e.target.value })}>
                  <option value="sms">پیامک</option><option value="email">ایمیل</option><option value="in_app">درون‌برنامه‌ای</option>
                </select>
                <Input placeholder="موضوع (فقط ایمیل)" value={tplForm.subjectPattern} onChange={(e) => setTplForm({ ...tplForm, subjectPattern: e.target.value })} />
                <textarea className="min-h-24 w-full rounded-md border bg-background px-2 py-2 text-xs" placeholder="متن با {{متغیر}}" value={tplForm.bodyPattern} onChange={(e) => setTplForm({ ...tplForm, bodyPattern: e.target.value })} />
                <Button disabled={busy} className="w-full" onClick={() => act(async () => {
                  await apiFetch("/api/v1/office/communication/templates", { method: "POST", body: tplForm });
                  setTplForm({ code: "", channel: "sms", subjectPattern: "", bodyPattern: "" });
                }, "قالب ذخیره شد.")}>ذخیره</Button>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {tab === "announcements" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle className="text-sm">اطلاعیه‌های داخلی</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              {announcements.map((a) => (
                <div key={a.id} className="rounded-lg border p-3 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold">{a.titleFa}</span>
                    <Badge variant="secondary">مخاطب: {AUD_FA[a.audienceKind]}{a.audienceRef ? ` (${a.audienceRef})` : ""}</Badge>
                    <Badge variant={a.status === "published" ? "default" : "outline"}>{a.status === "draft" ? "پیش‌نویس" : a.status === "published" ? "منتشرشده" : "بایگانی"}</Badge>
                    {a.pinned && <Badge variant="outline">سنجاق</Badge>}
                  </div>
                  <p className="mt-1 text-muted-foreground">{a.bodyFa}</p>
                  {a.status === "draft" && (
                    <div className="mt-2 flex gap-1">
                      <Button size="sm" variant="outline" disabled={busy} onClick={() => act(() => apiFetch(`/api/v1/office/communication/announcements/${a.id}/publish`, { method: "POST", body: {} }))}>انتشار</Button>
                      <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(() => apiFetch(`/api/v1/office/communication/announcements/${a.id}/archive`, { method: "POST", body: {} }))}>بایگانی</Button>
                    </div>
                  )}
                </div>
              ))}
              {announcements.length === 0 && <p className="py-3 text-xs text-muted-foreground">اطلاعیه‌ای ثبت نشده است.</p>}
            </CardContent>
          </Card>
          {canAnnounce && (
            <Card>
              <CardHeader><CardTitle className="text-sm">اطلاعیهٔ جدید</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                <Input placeholder="عنوان" value={annForm.titleFa} onChange={(e) => setAnnForm({ ...annForm, titleFa: e.target.value })} />
                <textarea className="min-h-24 w-full rounded-md border bg-background px-2 py-2 text-xs" placeholder="متن" value={annForm.bodyFa} onChange={(e) => setAnnForm({ ...annForm, bodyFa: e.target.value })} />
                <div className="grid grid-cols-2 gap-2">
                  <select className="rounded-md border bg-background px-2 py-2 text-xs" value={annForm.audienceKind} onChange={(e) => setAnnForm({ ...annForm, audienceKind: e.target.value })}>
                    <option value="all">همه</option><option value="department">واحد</option><option value="role">نقش</option>
                  </select>
                  <Input placeholder="کد واحد/نقش" value={annForm.audienceRef} onChange={(e) => setAnnForm({ ...annForm, audienceRef: e.target.value })} />
                </div>
                <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={annForm.pinned} onChange={(e) => setAnnForm({ ...annForm, pinned: e.target.checked })} /> سنجاق‌شده (اولویت بالا)</label>
                <Button disabled={busy || !annForm.titleFa || !annForm.bodyFa} className="w-full"
                  onClick={() => act(async () => {
                    await apiFetch("/api/v1/office/communication/announcements", { method: "POST", body: { ...annForm, audienceRef: annForm.audienceRef || undefined } });
                    setAnnForm({ titleFa: "", bodyFa: "", audienceKind: "all", audienceRef: "", pinned: false, publishNow: true });
                  }, "اطلاعیه ثبت و توزیع شد.")}>ثبت و انتشار</Button>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {tab === "outbox" && (
        <Card>
          <CardHeader><CardTitle className="text-sm">تاریخچهٔ پیام‌های خروجی و وضعیت تحویل</CardTitle></CardHeader>
          <CardContent>
            <table className="w-full text-right text-xs">
              <thead><tr className="text-muted-foreground"><th className="py-1">کانال</th><th>گیرنده</th><th>نوع</th><th>وضعیت</th><th>اولویت</th><th>زمان</th></tr></thead>
              <tbody>
                {messages.map((m) => (
                  <tr key={m.id} className="border-t">
                    <td className="py-1.5">{m.channel === "sms" ? "پیامک" : "ایمیل"}</td>
                    <td className="ltr-iso">{m.recipient}</td>
                    <td className="ltr-iso">{m.kind}</td>
                    <td><Badge variant={m.status === "sent" ? "default" : m.status === "failed" ? "destructive" : "secondary"}>{STATUS_FA[m.status] ?? m.status}</Badge></td>
                    <td>{m.priority}</td>
                    <td>{formatJalali(m.sentAt ?? m.createdAt, { withTime: true })}</td>
                  </tr>
                ))}
                {messages.length === 0 && <tr><td colSpan={6} className="py-3 text-muted-foreground">پیامی ثبت نشده است.</td></tr>}
              </tbody>
            </table>
            <p className="mt-2 text-[10px] text-muted-foreground">
              حمل‌کنندهٔ فعال: حالت کنسول (تا انتخاب سرویس‌دهندهٔ واقعی — OD-04/OD-05). هر تلاش ارسال با وضعیت و تعداد تلاش ثبت می‌شود.
            </p>
          </CardContent>
        </Card>
      )}

      {tab === "preferences" && (
        <Card>
          <CardTitle className="px-4 pt-4 text-sm">ترجیحات اعلان من (برای هر رویداد)</CardTitle>
          <CardContent className="p-4">
            <table className="w-full text-right text-xs">
              <thead><tr className="text-muted-foreground"><th className="py-1">رویداد</th><th>درون‌برنامه‌ای</th><th>ایمیل</th><th>پیامک</th></tr></thead>
              <tbody>
                {eventKinds.map((k) => {
                  const p = prefs[k] ?? (defaults.overrides?.[k] ?? defaults.default ?? { in_app: true, email: false, sms: false });
                  return (
                    <tr key={k} className="border-t">
                      <td className="py-1.5 ltr-iso">{k}</td>
                      {(["in_app", "email", "sms"] as const).map((ch) => (
                        <td key={ch}>
                          <input type="checkbox" disabled={ch === "in_app"} checked={p[ch] === true}
                            onChange={(e) => setPrefs({ ...prefs, [k]: { ...p, [ch]: e.target.checked } })} />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <Button className="mt-3" disabled={busy} onClick={() => act(() => apiFetch("/api/v1/office/communication/preferences", { method: "PUT", body: { prefs } }), "ترجیحات ذخیره شد.")}>
              ذخیرهٔ ترجیحات
            </Button>
            <p className="mt-2 text-[10px] text-muted-foreground">کانال درون‌برنامه‌ای همیشه فعال است؛ اطلاع‌رسانی حساس هرگز از کانال‌های ناامن ارسال نمی‌شود.</p>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
