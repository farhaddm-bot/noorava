"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch, ensureCsrf, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Loader2, Plus, UserMinus } from "lucide-react";
import { formatJalali } from "@/lib/jalali";

interface Household {
  id: string;
  nameFa: string | null;
  address: string | null;
  notes: string | null;
  members: Array<{ id: string; personId: string; name: string; phone: string | null; relation: string; isHead: boolean; joinedAt: string; endedAt: string | null; active: boolean }>;
  beneficiaries: Array<{ id: string; beneficiaryCode: string; status: string; name: string }>;
}

const REL_FA: Record<string, string> = {
  head: "سرپرست", spouse: "همسر", child: "فرزند", parent: "والد", guardian: "سرپرست قانونی",
  dependent: "متکی", sibling: "خواهر/برادر", other: "سایر",
};

export function HouseholdDetailPanel({ householdId }: { householdId: string }) {
  const [h, setH] = useState<Household | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [pQuery, setPQuery] = useState("");
  const [pResults, setPResults] = useState<Array<{ id: string; firstName: string; lastName: string }>>([]);
  const [relation, setRelation] = useState("child");
  const [isHead, setIsHead] = useState(false);
  const [pending, setPending] = useState(false);

  const load = useCallback(() => {
    apiFetch<Household>(`/api/v1/office/households/${householdId}`).then(setH).catch(() => setH(null));
  }, [householdId]);
  useEffect(() => {
    load();
  }, [load]);

  async function act(fn: () => Promise<unknown>, okText: string) {
    setPending(true);
    setMsg(null);
    try {
      await ensureCsrf();
      await fn();
      setMsg({ kind: "ok", text: okText });
      load();
    } catch (err) {
      setMsg({ kind: "err", text: err instanceof ApiClientError ? err.userMessage : "خطا" });
    } finally {
      setPending(false);
    }
  }

  if (!h) return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;

  return (
    <div className="space-y-6">
      {msg && (
        <Alert variant={msg.kind === "ok" ? "default" : "destructive"} className={msg.kind === "ok" ? "border-state-success/40" : ""}>
          <AlertDescription>{msg.text}</AlertDescription>
        </Alert>
      )}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-lg font-extrabold">{h.nameFa ?? "خانوار"}</CardTitle>
          <CardDescription>{h.address ?? "بدون نشانی"}</CardDescription>
        </CardHeader>
      </Card>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">اعضا</CardTitle>
          <CardDescription>عضویت تکراری و عضویت هم‌زمان در دو خانوار مسدود است؛ خاتمه عضویت تاریخچه را نگه می‌دارد.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-1.5">
          {h.members.map((m) => (
            <div key={m.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm ${m.active ? "" : "opacity-50"}`}>
              <span className="font-medium">{m.name}{m.isHead && <Badge className="ms-1.5 bg-primary/10 text-primary font-normal">سرپرست</Badge>}</span>
              <Badge variant="secondary" className="font-normal">{REL_FA[m.relation] ?? m.relation}</Badge>
              <span className="text-xs text-muted-foreground ltr-iso">{m.phone ?? ""}</span>
              <span className="text-xs text-muted-foreground">
                {m.active ? `از ${formatJalali(m.joinedAt)}` : `خاتمه: ${formatJalali(m.endedAt ?? "")}`}
              </span>
              {m.active && (
                <Button size="sm" variant="ghost" className="h-7 text-destructive" disabled={pending}
                  onClick={() => act(() => apiFetch(`/api/v1/office/households/members/${m.id}`, { method: "DELETE" }), "عضویت خاتمه یافت.")}>
                  <UserMinus className="h-4 w-4" /> خاتمه
                </Button>
              )}
            </div>
          ))}
          {/* Add member */}
          <div className="space-y-2 border-t pt-3">
            <div className="flex flex-wrap gap-2">
              <Input value={pQuery} onChange={(e) => setPQuery(e.target.value)} placeholder="جستجوی شخص برای افزودن…" className="min-w-44 flex-1" />
              <Button variant="outline" size="sm" onClick={async () => {
                if (pQuery.trim().length < 2) return;
                const res = await apiFetch<Array<{ id: string; firstName: string; lastName: string }>>(`/api/v1/office/people?q=${encodeURIComponent(pQuery.trim())}&pageSize=8`);
                setPResults(res);
              }}>جستجو</Button>
              <Select value={relation} onValueChange={setRelation}>
                <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {Object.entries(REL_FA).map(([c, l]) => <SelectItem key={c} value={c}>{l}</SelectItem>)}
                </SelectContent>
              </Select>
              <label className="flex items-center gap-1.5 text-xs">
                <input type="checkbox" checked={isHead} onChange={(e) => setIsHead(e.target.checked)} /> سرپرست
              </label>
            </div>
            {pResults.length > 0 && (
              <div className="max-h-40 space-y-1 overflow-y-auto rounded-xl border p-2">
                {pResults.map((p) => (
                  <div key={p.id} className="flex items-center justify-between rounded-lg px-3 py-1.5 text-sm hover:bg-muted">
                    <span>{p.firstName} {p.lastName}</span>
                    <Button size="sm" variant="outline" className="h-7" disabled={pending}
                      onClick={() => act(() => apiFetch(`/api/v1/office/households/${h.id}/members`, { method: "POST", body: { personId: p.id, relation, isHead } }), "عضو افزوده شد.")}>
                      <Plus className="h-4 w-4" /> افزودن
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {h.beneficiaries.length > 0 && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">همراهان نور این خانوار</CardTitle></CardHeader>
          <CardContent className="space-y-1.5">
            {h.beneficiaries.map((b) => (
              <div key={b.id} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-sm">
                <span>{b.name}</span>
                <Badge variant="outline" className="font-normal ltr-iso">{b.beneficiaryCode}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
