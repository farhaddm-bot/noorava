"use client";

/**
 * Organization console (STAGE 6 §1) — locations, teams, positions, policies
 * and the org chart. Single foundation, location-aware (D-030).
 */
import { useCallback, useEffect, useState } from "react";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";

interface Location { id: string; code: string; nameFa: string; city: string | null; isPrimary: boolean; isActive: boolean; _count?: { teams: number; employees: number; events: number } }
interface Team { id: string; code: string; nameFa: string; department?: { nameFa: string } | null; location?: { nameFa: string } | null; isActive: boolean }
interface Position { id: string; code: string; titleFa: string; level: string; family: string | null; _count?: { employees: number } }
interface Policy { id: string; code: string; titleFa: string; category: string; version: number; status: string; effectiveFrom: string | null; effectiveTo: string | null }
interface Chart { departments: Array<{ id: string; nameFa: string; parent?: { nameFa: string } | null; _count: { memberships: number; teams: number; employees: number } }>; }

type Tab = "locations" | "teams" | "positions" | "policies" | "chart";
const TABS: Array<{ key: Tab; label: string }> = [
  { key: "locations", label: "نقاط حضور" },
  { key: "teams", label: "تیم‌ها" },
  { key: "positions", label: "پست‌های سازمانی" },
  { key: "policies", label: "مقررات سازمانی" },
  { key: "chart", label: "چارت سازمانی" },
];

const LEVEL_FA: Record<string, string> = { executive: "مدیریت ارشد", manager: "مدیر", supervisor: "سرپرست", staff: "کارشناس", volunteer: "داوطلب" };
const STATUS_FA: Record<string, string> = { draft: "پیش‌نویس", active: "فعال", retired: "بازنشسته" };

export function OrgConsole({ canManage }: { canManage: { locations: boolean; teams: boolean; positions: boolean; policies: boolean } }) {
  const [tab, setTab] = useState<Tab>("locations");
  const [locations, setLocations] = useState<Location[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [policies, setPolicies] = useState<Policy[]>([]);
  const [chart, setChart] = useState<Chart | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [locForm, setLocForm] = useState({ code: "", nameFa: "", city: "" });
  const [teamForm, setTeamForm] = useState({ code: "", nameFa: "" });
  const [posForm, setPosForm] = useState({ code: "", titleFa: "", level: "staff" });
  const [polForm, setPolForm] = useState({ code: "", titleFa: "", bodyFa: "" });

  const load = useCallback(() => {
    apiFetch<Location[]>("/api/v1/office/org/locations").then((d) => setLocations(d ?? [])).catch(() => setLocations([]));
    apiFetch<Team[]>("/api/v1/office/org/teams").then((d) => setTeams(d ?? [])).catch(() => setTeams([]));
    apiFetch<Position[]>("/api/v1/office/org/positions").then((d) => setPositions(d ?? [])).catch(() => setPositions([]));
    apiFetch<Policy[]>("/api/v1/office/org/policies?all=1").then((d) => setPolicies(d ?? [])).catch(() => setPolicies([]));
    apiFetch<Chart>("/api/v1/office/org/chart").then((d) => setChart(d ?? null)).catch(() => setChart(null));
  }, []);
  useEffect(load, [load]);

  const post = async (path: string, body: unknown, okMsg: string) => {
    setBusy(true); setMsg("");
    try {
      await apiFetch(path, { method: "POST", body });
      setMsg(okMsg); load();
    } catch (e) {
      setMsg(e instanceof ApiClientError ? e.userMessage : "خطا");
    } finally { setBusy(false); }
  };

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

      {tab === "locations" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle className="text-sm">نقاط حضور و شعب</CardTitle></CardHeader>
            <CardContent>
              <table className="w-full text-right text-xs">
                <thead><tr className="text-muted-foreground"><th className="py-1">کد</th><th>نام</th><th>شهر</th><th>تیم‌ها</th><th>کارکنان</th><th>وضعیت</th></tr></thead>
                <tbody>
                  {locations.map((l) => (
                    <tr key={l.id} className="border-t">
                      <td className="py-1.5 font-bold ltr-iso">{l.code}{l.isPrimary && <Badge className="ms-1 text-[10px]">اصلی</Badge>}</td>
                      <td>{l.nameFa}</td><td>{l.city ?? "—"}</td>
                      <td className="ltr-iso">{l._count?.teams ?? 0}</td><td className="ltr-iso">{l._count?.employees ?? 0}</td>
                      <td>{l.isActive ? "فعال" : "غیرفعال"}</td>
                    </tr>
                  ))}
                  {locations.length === 0 && <tr><td colSpan={6} className="py-3 text-muted-foreground">موردی ثبت نشده است.</td></tr>}
                </tbody>
              </table>
            </CardContent>
          </Card>
          {canManage.locations && (
            <Card>
              <CardHeader><CardTitle className="text-sm">افزودن نقطهٔ حضور</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                <Input placeholder="کد (LOC-2)" value={locForm.code} onChange={(e) => setLocForm({ ...locForm, code: e.target.value })} />
                <Input placeholder="نام" value={locForm.nameFa} onChange={(e) => setLocForm({ ...locForm, nameFa: e.target.value })} />
                <Input placeholder="شهر" value={locForm.city} onChange={(e) => setLocForm({ ...locForm, city: e.target.value })} />
                <Button disabled={busy} onClick={() => post("/api/v1/office/org/locations", { ...locForm, isPrimary: locations.length === 0 }, "ثبت شد.")} className="w-full">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "ثبت"}
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {tab === "teams" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle className="text-sm">تیم‌ها</CardTitle></CardHeader>
            <CardContent>
              <table className="w-full text-right text-xs">
                <thead><tr className="text-muted-foreground"><th className="py-1">کد</th><th>نام</th><th>واحد</th><th>موقعیت</th><th>وضعیت</th></tr></thead>
                <tbody>
                  {teams.map((t) => (
                    <tr key={t.id} className="border-t">
                      <td className="py-1.5 font-bold ltr-iso">{t.code}</td><td>{t.nameFa}</td>
                      <td>{t.department?.nameFa ?? "—"}</td><td>{t.location?.nameFa ?? "—"}</td>
                      <td>{t.isActive ? "فعال" : "غیرفعال"}</td>
                    </tr>
                  ))}
                  {teams.length === 0 && <tr><td colSpan={5} className="py-3 text-muted-foreground">تیمی ثبت نشده است.</td></tr>}
                </tbody>
              </table>
            </CardContent>
          </Card>
          {canManage.teams && (
            <Card>
              <CardHeader><CardTitle className="text-sm">افزودن تیم</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                <Input placeholder="کد" value={teamForm.code} onChange={(e) => setTeamForm({ ...teamForm, code: e.target.value })} />
                <Input placeholder="نام" value={teamForm.nameFa} onChange={(e) => setTeamForm({ ...teamForm, nameFa: e.target.value })} />
                <Button disabled={busy} onClick={() => post("/api/v1/office/org/teams", teamForm, "ثبت شد.")} className="w-full">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "ثبت"}
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {tab === "positions" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle className="text-sm">پست‌های سازمانی</CardTitle></CardHeader>
            <CardContent>
              <table className="w-full text-right text-xs">
                <thead><tr className="text-muted-foreground"><th className="py-1">کد</th><th>عنوان</th><th>سطح</th><th>خانواده</th><th>کارکنان</th></tr></thead>
                <tbody>
                  {positions.map((p) => (
                    <tr key={p.id} className="border-t">
                      <td className="py-1.5 font-bold ltr-iso">{p.code}</td><td>{p.titleFa}</td>
                      <td>{LEVEL_FA[p.level] ?? p.level}</td><td>{p.family ?? "—"}</td>
                      <td className="ltr-iso">{p._count?.employees ?? 0}</td>
                    </tr>
                  ))}
                  {positions.length === 0 && <tr><td colSpan={5} className="py-3 text-muted-foreground">پستی ثبت نشده است.</td></tr>}
                </tbody>
              </table>
            </CardContent>
          </Card>
          {canManage.positions && (
            <Card>
              <CardHeader><CardTitle className="text-sm">افزودن پست</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                <Input placeholder="کد" value={posForm.code} onChange={(e) => setPosForm({ ...posForm, code: e.target.value })} />
                <Input placeholder="عنوان" value={posForm.titleFa} onChange={(e) => setPosForm({ ...posForm, titleFa: e.target.value })} />
                <select className="w-full rounded-md border bg-background px-2 py-2 text-xs" value={posForm.level} onChange={(e) => setPosForm({ ...posForm, level: e.target.value })}>
                  {Object.entries(LEVEL_FA).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <Button disabled={busy} onClick={() => post("/api/v1/office/org/positions", posForm, "ثبت شد.")} className="w-full">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "ثبت"}
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {tab === "policies" && (
        <div className="grid gap-4 lg:grid-cols-3">
          <Card className="lg:col-span-2">
            <CardHeader><CardTitle className="text-sm">مقررات سازمانی (نسخه‌بندی‌شده)</CardTitle></CardHeader>
            <CardContent>
              <table className="w-full text-right text-xs">
                <thead><tr className="text-muted-foreground"><th className="py-1">کد</th><th>عنوان</th><th>نسخه</th><th>وضعیت</th></tr></thead>
                <tbody>
                  {policies.map((p) => (
                    <tr key={p.id} className="border-t">
                      <td className="py-1.5 font-bold ltr-iso">{p.code}</td><td>{p.titleFa}</td>
                      <td className="ltr-iso">v{p.version}</td>
                      <td><Badge variant={p.status === "active" ? "default" : "secondary"}>{STATUS_FA[p.status] ?? p.status}</Badge></td>
                    </tr>
                  ))}
                  {policies.length === 0 && <tr><td colSpan={4} className="py-3 text-muted-foreground">مقرراتی ثبت نشده است.</td></tr>}
                </tbody>
              </table>
            </CardContent>
          </Card>
          {canManage.policies && (
            <Card>
              <CardHeader><CardTitle className="text-sm">ایجاد نسخهٔ جدید</CardTitle></CardHeader>
              <CardContent className="space-y-2">
                <Input placeholder="کد (org_policy.attendance)" value={polForm.code} onChange={(e) => setPolForm({ ...polForm, code: e.target.value })} />
                <Input placeholder="عنوان" value={polForm.titleFa} onChange={(e) => setPolForm({ ...polForm, titleFa: e.target.value })} />
                <textarea className="min-h-24 w-full rounded-md border bg-background px-2 py-2 text-xs" placeholder="متن مقرره" value={polForm.bodyFa} onChange={(e) => setPolForm({ ...polForm, bodyFa: e.target.value })} />
                <Button disabled={busy} onClick={() => post("/api/v1/office/org/policies", polForm, "نسخهٔ جدید ثبت شد؛ نسخهٔ پیشین بازنشسته می‌شود.")} className="w-full">
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "ثبت نسخه"}
                </Button>
                <p className="text-[10px] leading-relaxed text-muted-foreground">هر ثبت یک نسخهٔ جدید ایجاد می‌کند؛ نسخه‌های پیشین حفظ می‌شوند.</p>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {tab === "chart" && chart && (
        <Card>
          <CardHeader><CardTitle className="text-sm">چارت سازمانی — واحدها، تیم‌ها و خطوط گزارش‌دهی</CardTitle></CardHeader>
          <CardContent>
            <div className="grid gap-2 md:grid-cols-2">
              {chart.departments.map((d) => (
                <div key={d.id} className="rounded-lg border p-3 text-xs">
                  <p className="font-bold">{d.nameFa} {d.parent && <span className="text-muted-foreground">← {d.parent.nameFa}</span>}</p>
                  <p className="mt-1 text-muted-foreground">کارکنان عضو: <span className="ltr-iso">{d._count.memberships}</span> · تیم‌ها: <span className="ltr-iso">{d._count.teams}</span> · پروندهٔ پرسنلی: <span className="ltr-iso">{d._count.employees}</span></p>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
