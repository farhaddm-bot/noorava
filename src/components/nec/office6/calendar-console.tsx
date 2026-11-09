"use client";

/**
 * Calendar console (STAGE 6 §4) — meetings, appointments, beneficiary visits,
 * follow-ups, campaign/production schedules and reminders with Jalali dates,
 * recurrence and invite responses.
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";
import { formatJalali, toFaDigits } from "@/lib/jalali";

interface Attendee { userId: string; response: string; user: { id: string; displayNameFa: string } }
interface Event {
  id: string; eventNo: string; kind: string; titleFa: string; descriptionFa: string | null;
  startAt: string; endAt: string | null; allDay: boolean; status: string;
  locationFa: string | null; recurrence: string;
  organizer: { id: string; displayNameFa: string };
  attendees: Attendee[];
}

const KIND_FA: Record<string, string> = {
  meeting: "جلسه", appointment: "قرار", beneficiary_visit: "بازدید همراه نور",
  follow_up: "پیگیری", campaign: "کمپین", production: "تولید", reminder: "یادآور", internal: "داخلی",
};
const STATUS_FA: Record<string, string> = { planned: "برنامه‌ریزی‌شده", confirmed: "تأییدشده", done: "انجام‌شده", cancelled: "لغو" };
const RESP_FA: Record<string, string> = { pending: "در انتظار پاسخ", accepted: "پذیرفته", declined: "رد" };

export function CalendarConsole({ canManage }: { canManage: boolean }) {
  const [rows, setRows] = useState<Event[]>([]);
  const [kind, setKind] = useState("");
  const [mine, setMine] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState({
    kind: "meeting", titleFa: "", startAt: "", endAt: "",
    locationFa: "", attendeeUserIds: "", recurrence: "none", recurrenceUntil: "",
  });

  const load = useCallback(() => {
    const p = new URLSearchParams();
    if (kind) p.set("kind", kind);
    if (mine) p.set("mine", "1");
    apiFetch<Event[]>(`/api/v1/office/calendar/events?${p}`).then((d) => setRows(d ?? [])).catch(() => setRows([]));
  }, [kind, mine]);
  useEffect(load, [load]);

  const act = async (fn: () => Promise<unknown>, okMsg = "انجام شد.") => {
    setBusy(true); setMsg("");
    try { await fn(); setMsg(okMsg); load(); }
    catch (e) { setMsg(e instanceof ApiClientError ? e.userMessage : "خطا"); }
    finally { setBusy(false); }
  };

  const create = () => act(async () => {
    await apiFetch("/api/v1/office/calendar/events", {
      method: "POST",
      body: {
        kind: form.kind, titleFa: form.titleFa,
        startAt: form.startAt ? new Date(form.startAt).toISOString() : undefined,
        endAt: form.endAt ? new Date(form.endAt).toISOString() : undefined,
        locationFa: form.locationFa || undefined,
        attendeeUserIds: form.attendeeUserIds ? form.attendeeUserIds.split(",").map((s) => s.trim()).filter(Boolean) : undefined,
        recurrence: form.recurrence,
        recurrenceUntil: form.recurrenceUntil ? new Date(form.recurrenceUntil).toISOString() : undefined,
      },
    });
    setForm({ ...form, titleFa: "", startAt: "", endAt: "", locationFa: "", attendeeUserIds: "" });
  }, "رویداد ثبت شد (برای تکرار، ردیف‌های سری ساخته می‌شود).");

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select className="rounded-md border bg-background px-2 py-1.5 text-xs" value={kind} onChange={(e) => setKind(e.target.value)}>
          <option value="">همهٔ انواع</option>
          {Object.entries(KIND_FA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={mine} onChange={(e) => setMine(e.target.checked)} /> رویدادهای من</label>
      </div>
      {msg && <p className="rounded-lg bg-muted px-3 py-2 text-xs">{msg}</p>}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader><CardTitle className="text-sm">تقویم سازمانی</CardTitle></CardHeader>
          <CardContent className="space-y-2">
            {rows.map((e) => (
              <div key={e.id} className="rounded-lg border p-3 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">{e.titleFa}</span>
                  <span className="ltr-iso text-muted-foreground">{e.eventNo}</span>
                  <Badge variant="secondary">{KIND_FA[e.kind] ?? e.kind}</Badge>
                  <Badge variant={e.status === "cancelled" ? "destructive" : "outline"}>{STATUS_FA[e.status] ?? e.status}</Badge>
                  {e.recurrence !== "none" && <Badge variant="outline">تکرار: {e.recurrence === "daily" ? "روزانه" : e.recurrence === "weekly" ? "هفتگی" : "ماهانه"}</Badge>}
                </div>
                <p className="mt-1 text-muted-foreground">
                  {toFaDigits(formatJalali(e.startAt, { withTime: true }))}{e.endAt ? ` — ${toFaDigits(formatJalali(e.endAt, { withTime: true }))}` : ""}
                  {e.locationFa ? ` · ${e.locationFa}` : ""} · سازمان‌دهنده: {e.organizer.displayNameFa}
                </p>
                {e.attendees.length > 0 && (
                  <p className="mt-1 text-muted-foreground">
                    شرکت‌کنندگان: {e.attendees.map((a) => `${a.user.displayNameFa} (${RESP_FA[a.response] ?? a.response})`).join("، ")}
                  </p>
                )}
                {canManage && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {(["confirmed", "done", "cancelled"] as const).map((s) => (
                      <Button key={s} size="sm" variant="outline" disabled={busy}
                        onClick={() => act(() => apiFetch(`/api/v1/office/calendar/events/${e.id}/status`, { method: "POST", body: { status: s } }))}>
                        {STATUS_FA[s]}
                      </Button>
                    ))}
                  </div>
                )}
                {!canManage && e.attendees.some((a) => a.userId === e.organizer.id) === false && e.attendees.length > 0 && (
                  <div className="mt-2 flex gap-1">
                    {(["accepted", "declined"] as const).map((r) => (
                      <Button key={r} size="sm" variant="outline" disabled={busy}
                        onClick={() => act(() => apiFetch("/api/v1/office/calendar/invite-response", { method: "POST", body: { eventId: e.id, response: r } }))}>
                        {r === "accepted" ? "می‌آیم" : "نمی‌آیم"}
                      </Button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {rows.length === 0 && <p className="py-3 text-xs text-muted-foreground">رویدادی یافت نشد.</p>}
          </CardContent>
        </Card>

        {canManage && (
          <Card>
            <CardHeader><CardTitle className="text-sm">رویداد جدید</CardTitle></CardHeader>
            <CardContent className="space-y-2">
              <select className="w-full rounded-md border bg-background px-2 py-2 text-xs" value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })}>
                {Object.entries(KIND_FA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <Input placeholder="عنوان" value={form.titleFa} onChange={(e) => setForm({ ...form, titleFa: e.target.value })} />
              <div className="grid grid-cols-2 gap-2">
                <Input type="datetime-local" value={form.startAt} onChange={(e) => setForm({ ...form, startAt: e.target.value })} />
                <Input type="datetime-local" value={form.endAt} onChange={(e) => setForm({ ...form, endAt: e.target.value })} />
              </div>
              <Input placeholder="مکان" value={form.locationFa} onChange={(e) => setForm({ ...form, locationFa: e.target.value })} />
              <Input placeholder="شناسهٔ شرکت‌کنندگان (با کاما)" value={form.attendeeUserIds} onChange={(e) => setForm({ ...form, attendeeUserIds: e.target.value })} />
              <div className="grid grid-cols-2 gap-2">
                <select className="rounded-md border bg-background px-2 py-2 text-xs" value={form.recurrence} onChange={(e) => setForm({ ...form, recurrence: e.target.value })}>
                  <option value="none">بدون تکرار</option><option value="daily">روزانه</option>
                  <option value="weekly">هفتگی</option><option value="monthly">ماهانه</option>
                </select>
                <Input type="date" value={form.recurrenceUntil} onChange={(e) => setForm({ ...form, recurrenceUntil: e.target.value })} />
              </div>
              <Button disabled={busy || !form.titleFa || !form.startAt} onClick={create} className="w-full">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "ثبت رویداد"}
              </Button>
              <p className="text-[10px] text-muted-foreground">زمان‌ها با تقویم شمسی نمایش داده می‌شوند؛ بازدیدهای همراه نور فقط برای کارکنان مجاز ثبت می‌شود.</p>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
}
