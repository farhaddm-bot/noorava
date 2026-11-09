"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { apiFetch, ensureCsrf, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, LogIn, ShieldCheck } from "lucide-react";

/** Public portal login form (donors/customers/beneficiaries). */
export function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [identity, setIdentity] = useState("");
  const [password, setPassword] = useState("");
  const [totp, setTotp] = useState("");
  const [needTotp, setNeedTotp] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      await ensureCsrf();
      await apiFetch("/api/v1/auth/login", {
        method: "POST",
        body: { identity, password, ...(needTotp && totp ? { totp } : {}), portal: "public" },
      });
      const next = params.get("next") || "/account";
      router.push(next.startsWith("/") ? next : "/account");
      router.refresh();
    } catch (err) {
      if (err instanceof ApiClientError && err.code === "MFA_REQUIRED") {
        setNeedTotp(true);
        setError("کد تأیید دومرحله‌ای را وارد کنید.");
      } else if (err instanceof ApiClientError) {
        setError(err.userMessage);
      } else {
        setError("خطای غیرمنتظره رخ داد.");
      }
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="identity">ایمیل یا شماره موبایل</Label>
        <Input
          id="identity"
          dir="ltr"
          className="text-left"
          autoComplete="username"
          required
          value={identity}
          onChange={(e) => setIdentity(e.target.value)}
          placeholder="you@example.com"
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">رمز عبور</Label>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      {needTotp && (
        <div className="space-y-1.5">
          <Label htmlFor="totp" className="flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4" /> کد دومرحله‌ای (اپلیکیشن احراز هویت)
          </Label>
          <Input
            id="totp"
            dir="ltr"
            className="text-left tracking-[0.4em]"
            inputMode="numeric"
            maxLength={6}
            value={totp}
            onChange={(e) => setTotp(e.target.value)}
            placeholder="------"
          />
        </div>
      )}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
        ورود به پرتال عمومی
      </Button>
      <div className="flex items-center justify-between text-sm">
        <a href="/register" className="text-primary hover:underline">
          ساخت حساب جدید
        </a>
        <a href="/forgot-password" className="text-muted-foreground hover:underline">
          رمز عبور را فراموش کرده‌اید؟
        </a>
      </div>
    </form>
  );
}
