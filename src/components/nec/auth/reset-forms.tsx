"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, ensureCsrf, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, KeyRound } from "lucide-react";

/** Step 1 — request a password reset (no account enumeration). */
export function ForgotPasswordForm() {
  const [identity, setIdentity] = useState("");
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [resetToken, setResetToken] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setPending(true);
    try {
      await ensureCsrf();
      const data = await apiFetch<{ resetToken?: string }>("/api/v1/auth/password/reset-request", {
        method: "POST",
        body: { identity },
      });
      setResult("اگر حساب وجود داشته باشد، پیوند بازیابی صادر شده است.");
      setResetToken(data.resetToken ?? null);
    } catch (err) {
      setResult(err instanceof ApiClientError ? err.userMessage : "خطای غیرمنتظره.");
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {result && (
        <Alert>
          <AlertDescription>
            {result}
            {resetToken && (
              <a
                href={`/reset-password?token=${encodeURIComponent(resetToken)}`}
                className="mt-2 block text-primary hover:underline"
              >
                ادامه بازیابی رمز عبور →
              </a>
            )}
          </AlertDescription>
        </Alert>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="f-identity">ایمیل یا شماره موبایل حساب</Label>
        <Input id="f-identity" dir="ltr" className="text-left" required value={identity} onChange={(e) => setIdentity(e.target.value)} />
      </div>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
        ارسال درخواست بازیابی
      </Button>
    </form>
  );
}

/** Step 2 — set a new password with the single-use token. */
export function ResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      await ensureCsrf();
      await apiFetch("/api/v1/auth/password/reset-confirm", {
        method: "POST",
        body: { token, password },
      });
      setDone(true);
      setTimeout(() => {
        router.push("/login");
      }, 1500);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.userMessage : "خطای غیرمنتظره.");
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
      {done ? (
        <Alert className="border-state-success/40 bg-state-success/5">
          <AlertDescription>رمز عبور تغییر کرد. اکنون وارد شوید.</AlertDescription>
        </Alert>
      ) : (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="r-password">رمز عبور جدید (حداقل ۱۰ نویسه، شامل حرف و عدد)</Label>
            <Input
              id="r-password"
              type="password"
              autoComplete="new-password"
              required
              minLength={10}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
          <Button type="submit" className="w-full" disabled={pending || !token}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
            تغییر رمز عبور
          </Button>
        </>
      )}
    </form>
  );
}
