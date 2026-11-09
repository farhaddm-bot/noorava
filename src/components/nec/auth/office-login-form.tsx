"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { apiFetch, ensureCsrf, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, LockKeyhole, ShieldCheck } from "lucide-react";

/** Internal portal login — requires an active organizational membership. */
export function OfficeLoginForm() {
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
        body: { identity, password, ...(needTotp && totp ? { totp } : {}), portal: "office" },
      });
      const next = params.get("next") || "/office";
      router.push(next.startsWith("/office") ? next : "/office");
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
        <Label htmlFor="o-identity">ایمیل سازمانی یا شماره موبایل</Label>
        <Input
          id="o-identity"
          dir="ltr"
          className="text-left"
          autoComplete="username"
          required
          value={identity}
          onChange={(e) => setIdentity(e.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="o-password">رمز عبور</Label>
        <Input
          id="o-password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      {needTotp && (
        <div className="space-y-1.5">
          <Label htmlFor="o-totp" className="flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4" /> کد دومرحله‌ای
          </Label>
          <Input
            id="o-totp"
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
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <LockKeyhole className="h-4 w-4" />}
        ورود به پنل سازمانی
      </Button>
      <p className="text-xs text-muted-foreground">
        ورود به این بخش فقط برای کارکنان دارای عضویت سازمانی فعال مجاز است. حساب عمومی شما به پنل سازمانی راه ندارد.
      </p>
    </form>
  );
}
