"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Download, Loader2, Paperclip } from "lucide-react";
import { formatJalali } from "@/lib/jalali";

interface DocRow {
  id: string;
  kind: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

const KIND_FA: Record<string, string> = {
  identity: "هویتی", medical: "پزشکی", financial: "مالی", assessment: "ارزیابی",
  contract: "قرارداد", receipt: "رسید", other: "سایر",
};

function fmtSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} بایت`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} کیلوبایت`;
  return `${(bytes / 1024 / 1024).toFixed(1)} مگابایت`;
}

function getCsrf(): string {
  const m = document.cookie.match(/(?:^|;\s*)nec_csrf=([^;]+)/);
  return m ? decodeURIComponent(m[1]!) : "";
}

/**
 * Documents panel — private storage, upload with kind, authorized download.
 * Used for people / beneficiaries / cases via `basePath` + optional `canUpload`.
 */
export function DocumentsPanel({
  basePath,
  docs,
  canUpload,
  onUploaded,
}: {
  basePath: string;
  docs: DocRow[];
  canUpload: boolean;
  onUploaded?: () => void;
}) {
  const [kind, setKind] = useState("other");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  async function upload() {
    const file = inputRef.current?.files?.[0];
    if (!file) {
      setError("فایلی انتخاب نشده است.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const res = await fetch(basePath + "/documents", {
        method: "POST",
        headers: { "X-CSRF-Token": getCsrf() },
        credentials: "same-origin",
        body: (() => {
          const form = new FormData();
          form.set("file", file);
          form.set("kind", kind);
          return form;
        })(),
      });
      const json = (await res.json().catch(() => null)) as
        | { ok: true; data: unknown }
        | { ok: false; error: { code: string; message: string; userMessage: string } }
        | null;
      if (!res.ok || json?.ok === false) {
        throw new Error(json && json.ok === false ? json.error.userMessage : "بارگذاری ناموفق بود.");
      }
      if (inputRef.current) inputRef.current.value = "";
      onUploaded?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "خطای غیرمنتظره.");
    } finally {
      setPending(false);
    }
  }

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base">
          <Paperclip className="h-4 w-4 text-primary" /> اسناد
        </CardTitle>
        <CardDescription>
          ذخیره‌سازی خصوصی — دانلود فقط از مسیر مجاز و با ثبت در سجل حسابرسی. هیچ نشانی عمومی برای فایل‌ها وجود ندارد.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {error && <p className="rounded-lg bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</p>}
        <div className="space-y-1.5">
          {docs.length === 0 && <p className="text-sm text-muted-foreground">سندی ثبت نشده است.</p>}
          {docs.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm">
              <div className="flex items-center gap-2">
                <Badge variant="secondary" className="font-normal">{KIND_FA[d.kind] ?? d.kind}</Badge>
                <span className="text-xs text-muted-foreground">{fmtSize(d.sizeBytes)} · {formatJalali(d.createdAt)}</span>
              </div>
              <Button asChild variant="ghost" size="sm">
                <a href={`${basePath}/documents/${d.id}`}>
                  <Download className="h-4 w-4" /> دانلود
                </a>
              </Button>
            </div>
          ))}
        </div>
        {canUpload && (
          <div className="flex flex-wrap items-center gap-2 border-t pt-3">
            <Select value={kind} onValueChange={setKind}>
              <SelectTrigger className="w-36"><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(KIND_FA).map(([code, label]) => (
                  <SelectItem key={code} value={code}>{label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <input
              ref={inputRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp"
              className="file:me-3 file:rounded-lg file:border-0 file:bg-secondary file:px-3 file:py-1.5 file:text-sm file:text-secondary-foreground"
            />
            <Button size="sm" onClick={upload} disabled={pending}>
              {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              بارگذاری سند
            </Button>
            <span className="text-[11px] text-muted-foreground">PDF یا تصویر، حداکثر ۱۰ مگابایت</span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
