"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { apiFetch, ApiClientError } from "@/lib/client/api";
import { AuthShell } from "@/components/nec/auth/auth-shell";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2 } from "lucide-react";

function VerifyInner() {
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [state, setState] = useState<"loading" | "ok" | "error">("loading");
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!token) {
      const t0 = setTimeout(() => {
        setState("error");
        setMessage("پیوند تأیید نامعتبر است.");
      }, 0);
      return () => clearTimeout(t0);
    }
    let cancelled = false;
    apiFetch("/api/v1/auth/email/verify", { method: "POST", body: { token } })
      .then(() => {
        if (!cancelled) setState("ok");
      })
      .catch((err) => {
        if (cancelled) return;
        setState("error");
        setMessage(err instanceof ApiClientError ? err.userMessage : "خطای غیرمنتظره.");
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  if (state === "loading") {
    return (
      <p className="flex items-center justify-center gap-2 text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> در حال بررسی…
      </p>
    );
  }
  if (state === "ok") {
    return (
      <Alert className="border-state-success/40 bg-state-success/5">
        <AlertDescription>
          ایمیل شما تأیید شد ✅{" "}
          <a href="/account" className="text-primary hover:underline">
            رفتن به پرتال عمومی
          </a>
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <Alert variant="destructive">
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

export default function VerifyEmailPage() {
  return (
    <AuthShell title="تأیید ایمیل">
      <Suspense>
        <VerifyInner />
      </Suspense>
    </AuthShell>
  );
}
