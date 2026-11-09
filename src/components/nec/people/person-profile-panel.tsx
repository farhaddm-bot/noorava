"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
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
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { DocumentsPanel } from "@/components/nec/shared/documents-panel";
import { Loader2, GitMerge, Plus, Tag, Handshake, NotebookPen, ShieldCheck } from "lucide-react";
import { formatJalali } from "@/lib/jalali";

interface PersonDetail {
  id: string;
  firstName: string;
  lastName: string;
  nationalId: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  birthDate: string | null;
  preferredChannel: string | null;
  verificationStatus: string;
  status: string;
  registrationSource: string | null;
  relations: Array<{ id: string; kind: string; note: string | null }>;
  tags: Array<{ id: string; tag: string }>;
  consents: Array<{ id: string; kind: string; granted: boolean; grantedAt: string; revokedAt: string | null; note: string | null }>;
  interactions: Array<{ id: string; kind: string; summary: string; isInternal: boolean; occurredAt: string; caseId: string | null }>;
  relationships: Array<{ id: string; direction: string; kind: string; other: { id: string; name: string }; startedAt: string }>;
  household: { id: string; nameFa: string | null; relation: string } | null;
  beneficiary: { id: string; beneficiaryCode: string; status: string } | null;
  accounts: Array<{ id: string; displayNameFa: string; email: string | null; status: string }>;
  documents: Array<{ id: string; kind: string; mimeType: string; sizeBytes: number; createdAt: string }>;
  updateRequests: Array<{ id: string; status: string; payload: Record<string, string>; note: string | null; createdAt: string }>;
}

const RELATION_FA: Record<string, string> = {
  donor: "خیر", customer: "مشتری", beneficiary: "همراه نور", employee: "کارمند",
  volunteer: "داوطلب", corporate_representative: "نماینده سازمانی", other: "سایر",
};
const REL_KIND_FA: Record<string, string> = {
  head: "سرپرست", spouse: "همسر", child: "فرزند", parent: "والد", guardian: "سرپرست قانونی",
  dependent: "متکی", sibling: "خواهر/برادر", other: "سایر",
};
const CONSENT_FA: Record<string, string> = {
  privacy_policy: "حریم خصوصی", data_processing: "پردازش داده", marketing: "تبلیغات", photography: "تصویربرداری", other: "سایر",
};
const INTERACTION_FA: Record<string, string> = {
  note: "یادداشت", call: "تماس", sms: "پیامک", email: "ایمیل", visit: "بازدید", meeting: "جلسه",
};

export function PersonProfilePanel({ personId, can }: { personId: string; can: { update: boolean; merge: boolean } }) {
  const [d, setD] = useState<PersonDetail | null>(null);
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  const load = useCallback(() => {
    apiFetch<PersonDetail>(`/api/v1/office/people/${personId}`)
      .then(setD)
      .catch(() => setD(null));
  }, [personId]);
  useEffect(() => {
    load();
  }, [load]);

  async function act(fn: () => Promise<unknown>, okText: string) {
    try {
      await ensureCsrf();
      await fn();
      setMsg({ kind: "ok", text: okText });
      load();
    } catch (err) {
      setMsg({ kind: "err", text: err instanceof ApiClientError ? err.userMessage : "خطای غیرمنتظره." });
    }
  }

  if (!d) {
    return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>;
  }

  return (
    <div className="space-y-6">
      {msg && (
        <Alert variant={msg.kind === "ok" ? "default" : "destructive"} className={msg.kind === "ok" ? "border-state-success/40" : ""}>
          <AlertDescription>{msg.text}</AlertDescription>
        </Alert>
      )}

      {/* Identity */}
      <Card>
        <CardContent className="flex flex-wrap items-start justify-between gap-4 p-5">
          <div>
            <h1 className="text-lg font-extrabold">{d.firstName} {d.lastName}</h1>
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              <Badge variant="outline" className="font-normal ltr-iso">{d.phone ?? "بدون موبایل"}</Badge>
              {d.email && <Badge variant="outline" className="font-normal ltr-iso">{d.email}</Badge>}
              <Badge variant={d.verificationStatus === "verified" ? "default" : "secondary"} className={d.verificationStatus === "verified" ? "bg-state-success/10 text-state-success font-normal" : "font-normal"}>
                {d.verificationStatus === "verified" ? "هویت تأییدشده" : "هویت تأییدنشده"}
              </Badge>
              {d.beneficiary && (
                <Link href={`/office/beneficiaries/${d.beneficiary.id}`}>
                  <Badge className="bg-secondary text-secondary-foreground font-normal hover:bg-secondary">
                    همراه نور · {d.beneficiary.beneficiaryCode}
                  </Badge>
                </Link>
              )}
              {d.accounts.map((a) => (
                <Badge key={a.id} variant="outline" className="font-normal">حساب: {a.displayNameFa}</Badge>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              نشانی: {d.address ?? "—"} · تاریخ تولد: {d.birthDate ? formatJalali(d.birthDate) : "—"}
              {" · "}کانال ترجیحی: {RELATION_FA[d.preferredChannel ?? ""] ?? d.preferredChannel ?? "—"}
              {" · "}منبع: {d.registrationSource ?? "—"}
            </p>
          </div>
          {can.merge && <MergePanel personId={d.id} onMerged={() => load()} />}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {/* Relations + tags */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><Handshake className="h-4 w-4 text-primary" /> نسبت‌ها با خیریه</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {d.relations.length === 0 && <span className="text-sm text-muted-foreground">نسبتی ثبت نشده.</span>}
              {d.relations.map((r) => (
                <Badge key={r.id} variant="secondary" className="font-normal">{RELATION_FA[r.kind] ?? r.kind}</Badge>
              ))}
            </div>
            <div className="flex flex-wrap gap-1.5 border-t pt-2">
              <Tag className="h-4 w-4 text-muted-foreground" />
              {d.tags.length === 0 && <span className="text-xs text-muted-foreground">بدون برچسب</span>}
              {d.tags.map((t) => (
                <Badge key={t.id} variant="outline" className="font-normal">{t.tag}</Badge>
              ))}
            </div>
            {can.update && <TagEditor personId={d.id} existing={d.relations.map((r) => r.kind)} onDone={() => load()} />}
            {/* Person-to-person relationships */}
            <div className="border-t pt-2">
              <p className="mb-1 text-xs font-bold text-muted-foreground">نسبت‌های خانوادگی</p>
              {d.relationships.length === 0 && <p className="text-xs text-muted-foreground">ثبت نشده — از بخش خانوار مدیریت می‌شود.</p>}
              {d.relationships.map((r) => (
                <p key={r.id} className="text-xs">
                  {r.direction === "out" ? "→" : "←"} {REL_KIND_FA[r.kind] ?? r.kind} ·{" "}
                  <Link href={`/office/people/${r.other.id}`} className="text-primary hover:underline">{r.other.name}</Link>
                </p>
              ))}
            </div>
            {d.household && (
              <p className="border-t pt-2 text-xs">
                خانوار: <Link href={`/office/households/${d.household.id}`} className="text-primary hover:underline">{d.household.nameFa ?? d.household.id}</Link> ({REL_KIND_FA[d.household.relation] ?? d.household.relation})
              </p>
            )}
          </CardContent>
        </Card>

        {/* Consents */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><ShieldCheck className="h-4 w-4 text-primary" /> رضایت‌ها و حریم خصوصی</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {d.consents.length === 0 && <p className="text-sm text-muted-foreground">رکورد رضایتی ثبت نشده است.</p>}
            {d.consents.map((c) => (
              <div key={c.id} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-xs">
                <span className="font-medium">{CONSENT_FA[c.kind] ?? c.kind}</span>
                <Badge variant={c.granted ? "default" : "destructive"} className={c.granted ? "bg-state-success/10 text-state-success font-normal" : "font-normal"}>
                  {c.granted ? "رضایت داده" : "لغو شده"}
                </Badge>
                <span className="text-muted-foreground">{formatJalali(c.grantedAt)}</span>
              </div>
            ))}
            {can.update && <ConsentEditor personId={d.id} onDone={() => load()} />}
          </CardContent>
        </Card>

        {/* Interactions */}
        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base"><NotebookPen className="h-4 w-4 text-primary" /> تاریخچه تماس و یادداشت‌ها</CardTitle>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {d.interactions.length === 0 && <p className="text-sm text-muted-foreground">تعاملی ثبت نشده است.</p>}
            {d.interactions.map((i) => (
              <div key={i.id} className="rounded-lg bg-muted/40 px-3 py-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="secondary" className="font-normal">{INTERACTION_FA[i.kind] ?? i.kind}</Badge>
                  <span className="text-muted-foreground">{formatJalali(i.occurredAt, { withTime: true })}</span>
                </div>
                <p className="mt-1">{i.summary}</p>
              </div>
            ))}
            {can.update && <InteractionEditor personId={d.id} onDone={() => load()} />}
          </CardContent>
        </Card>
      </div>

      {/* Documents */}
      <DocumentsPanel
        basePath={`/api/v1/office/people/${d.id}`}
        docs={d.documents}
        canUpload={can.update}
        onUploaded={() => load()}
      />

      {/* Portal update requests */}
      {d.updateRequests.length > 0 && can.update && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">درخواست‌های تغییر پروفایل (پرتال همراه نور)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {d.updateRequests.map((u) => (
              <div key={u.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-xs">
                <span className="ltr-iso">{JSON.stringify(u.payload)}</span>
                <Badge variant={u.status === "pending" ? "secondary" : u.status === "approved" ? "default" : "destructive"} className="font-normal">
                  {u.status === "pending" ? "در انتظار بررسی" : u.status === "approved" ? "اعمال‌شده" : "ردشده"}
                </Badge>
                {u.status === "pending" && (
                  <div className="flex gap-1.5">
                    <Button size="sm" variant="outline" className="h-7 text-state-success" onClick={() => act(() => apiFetch(`/api/v1/office/people/update-requests?id=${u.id}`, { method: "POST", body: { decision: "approved" } }), "درخواست اعمال شد.")}>
                      تأیید و اعمال
                    </Button>
                    <Button size="sm" variant="outline" className="h-7 text-destructive" onClick={() => act(() => apiFetch(`/api/v1/office/people/update-requests?id=${u.id}`, { method: "POST", body: { decision: "rejected" } }), "درخواست رد شد.")}>
                      رد
                    </Button>
                  </div>
                )}
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

function TagEditor({ personId, existing, onDone }: { personId: string; existing: string[]; onDone: () => void }) {
  const [tag, setTag] = useState("");
  const [kind, setKind] = useState("volunteer");
  return (
    <div className="flex flex-wrap items-center gap-2 border-t pt-3">
      <Select value={kind} onValueChange={setKind}>
        <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
        <SelectContent>
          {Object.entries(RELATION_FA).filter(([code]) => !existing.includes(code)).map(([code, label]) => (
            <SelectItem key={code} value={code}>{label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="برچسب جدید…" className="w-44" maxLength={40} />
      <Button
        size="sm"
        variant="outline"
        onClick={async () => {
          await ensureCsrf();
          if (tag.trim()) {
            await apiFetch(`/api/v1/office/people/${personId}/tags`, { method: "POST", body: { tag: tag.trim() } }).catch(() => undefined);
            setTag("");
          } else {
            await apiFetch(`/api/v1/office/people/${personId}/relations`, { method: "POST", body: { kind } }).catch(() => undefined);
          }
          onDone();
        }}
      >
        <Plus className="h-4 w-4" /> افزودن
      </Button>
    </div>
  );
}

function ConsentEditor({ personId, onDone }: { personId: string; onDone: () => void }) {
  const [kind, setKind] = useState("privacy_policy");
  const [granted, setGranted] = useState(true);
  return (
    <div className="flex flex-wrap items-center gap-2 border-t pt-3">
      <Select value={kind} onValueChange={setKind}>
        <SelectTrigger className="w-44"><SelectValue /></SelectTrigger>
        <SelectContent>
          {Object.entries(CONSENT_FA).map(([code, label]) => <SelectItem key={code} value={code}>{label}</SelectItem>)}
        </SelectContent>
      </Select>
      <Select value={granted ? "granted" : "revoked"} onValueChange={(v) => setGranted(v === "granted")}>
        <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="granted">رضایت می‌دهد</SelectItem>
          <SelectItem value="revoked">لغو رضایت</SelectItem>
        </SelectContent>
      </Select>
      <Button size="sm" variant="outline" onClick={async () => {
        await ensureCsrf();
        await apiFetch(`/api/v1/office/people/${personId}/consents`, { method: "POST", body: { kind, granted } }).catch(() => undefined);
        onDone();
      }}>ثبت رضایت</Button>
    </div>
  );
}

function InteractionEditor({ personId, onDone }: { personId: string; onDone: () => void }) {
  const [kind, setKind] = useState("call");
  const [summary, setSummary] = useState("");
  return (
    <div className="flex flex-wrap items-center gap-2 border-t pt-3">
      <Select value={kind} onValueChange={setKind}>
        <SelectTrigger className="w-32"><SelectValue /></SelectTrigger>
        <SelectContent>
          {Object.entries(INTERACTION_FA).map(([code, label]) => <SelectItem key={code} value={code}>{label}</SelectItem>)}
        </SelectContent>
      </Select>
      <Input value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="خلاصه تماس/بازدید…" className="min-w-56 flex-1" maxLength={2000} />
      <Button size="sm" variant="outline" disabled={summary.trim().length < 2} onClick={async () => {
        await ensureCsrf();
        await apiFetch(`/api/v1/office/people/${personId}/interactions`, { method: "POST", body: { kind, summary: summary.trim(), isInternal: true } }).catch(() => undefined);
        setSummary("");
        onDone();
      }}>ثبت</Button>
    </div>
  );
}

/** Duplicate merge tool — `person.merge`. */
function MergePanel({ personId, onMerged }: { personId: string; onMerged: () => void }) {
  const [dupes, setDupes] = useState<Array<{ person: { id: string; firstName: string; lastName: string }; score: number }> | null>(null);
  const [reason, setReason] = useState("");
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function scan() {
    setDupes((await apiFetch<{ duplicates: Array<{ person: { id: string; firstName: string; lastName: string }; score: number }> }>(`/api/v1/office/people/duplicates?personId=${personId}`)).duplicates);
  }

  return (
    <div className="text-start">
      <Button variant="outline" size="sm" onClick={() => { setOpen(true); scan().catch(() => undefined); }}>
        <GitMerge className="h-4 w-4" /> ادغام مغایرت‌ها
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent className="max-w-lg">
          <AlertDialogHeader>
            <AlertDialogTitle>ادغام رکوردهای تکراری</AlertDialogTitle>
            <AlertDialogDescription>
              رکورد منتخب با این پرونده ادغام می‌شود؛ همه ارجاع‌ها منتقل و رکورد دوم بایگانی می‌شود. این عملیات کامل در سجل حسابرسی ثبت می‌گردد و از طریق API بازگشت‌پذیر نیست.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {dupes === null && <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />}
          {dupes?.length === 0 && <p className="text-sm text-muted-foreground">مغایرتی برای این پرونده یافت نشد.</p>}
          {dupes && dupes.length > 0 && (
            <div className="max-h-44 space-y-1.5 overflow-y-auto">
              {dupes.map((m) => (
                <label key={m.person.id} className={`flex cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-sm ${target === m.person.id ? "border-primary bg-secondary" : ""}`}>
                  <span className="flex items-center gap-2">
                    <input type="radio" name="mergeTarget" checked={target === m.person.id} onChange={() => setTarget(m.person.id)} />
                    {m.person.firstName} {m.person.lastName}
                  </span>
                  <Badge variant="outline" className="font-normal ltr-iso">{m.score}</Badge>
                </label>
              ))}
            </div>
          )}
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="دلیل ادغام (الزامی)…" maxLength={500} />
          {error && <p className="text-xs text-destructive">{error}</p>}
          <AlertDialogFooter>
            <AlertDialogCancel>انصراف</AlertDialogCancel>
            <AlertDialogAction
              disabled={!target || reason.trim().length < 5 || pending}
              onClick={async () => {
                setPending(true);
                setError(null);
                try {
                  await ensureCsrf();
                  await apiFetch(`/api/v1/office/people/${personId}/merge`, { method: "POST", body: { mergedId: target, reason: reason.trim() } });
                  setOpen(false);
                  onMerged();
                } catch (err) {
                  setError(err instanceof ApiClientError ? err.userMessage : "خطا در ادغام.");
                } finally {
                  setPending(false);
                }
              }}
            >
              ادغام کن
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
