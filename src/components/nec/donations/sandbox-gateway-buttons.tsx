"use client";

import { useState } from "react";
import { ensureCsrf, apiFetch } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Loader2, CheckCircle2, XCircle } from "lucide-react";

export function SandboxGatewayButtons({ authority }: { authority: string }) {
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  const complete = async (outcome: "success" | "failure") => {
    setBusy(outcome); setError("");
    try {
      await ensureCsrf();
      const res = await apiFetch<{ redirect: string }>(`/api/v1/payments/sandbox/${authority}/complete`, {
        method: "POST",
        body: { outcome },
      });
      window.location.href = res.redirect;
    } catch {
      setError("انجام عملیات ممکن نشد — صفحه را تازه‌سازی کنید.");
      setBusy("");
    }
  };

  return (
    <div className="space-y-2">
      <Button className="w-full bg-teal-700 hover:bg-teal-800" size="lg" onClick={() => complete("success")} disabled={!!busy}>
        {busy === "success" ? <Loader2 className="me-2 h-5 w-5 animate-spin" /> : <CheckCircle2 className="me-2 h-5 w-5" />}
        پرداخت موفق (شبیه‌سازی)
      </Button>
      <Button className="w-full" variant="outline" size="lg" onClick={() => complete("failure")} disabled={!!busy}>
        {busy === "failure" ? <Loader2 className="me-2 h-5 w-5 animate-spin" /> : <XCircle className="me-2 h-5 w-5" />}
        انصراف / پرداخت ناموفق
      </Button>
      {error && <p className="text-center text-sm text-red-600">{error}</p>}
    </div>
  );
}
