"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { apiFetch, ensureCsrf, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Card, CardContent } from "@/components/ui/card";
import { Loader2, UserCheck } from "lucide-react";

/** Accept an internal invitation: validate token, set password, activate account. */
export function AcceptInviteForm() {
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [error, setError] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (!token) setError("پیوند دعوت‌نامه نامعتبر است — توکنی یافت نشد.");
  }, [token]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      await ensureCsrf();
      await apiFetch("/api/v1/office/invitations/accept", { method: "POST", body: { token, password } });
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.userMessage : "خطای غیرمنتظره.");
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <Alert className="border-state-success/40 bg-state-success/5">
        <AlertDescription>
          حساب سازمانی شما فعال شد ✅{" "}
          <a href="/office/login" className="text-primary hover:underline">
            ورود به پنل سازمانی
          </a>
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <Card>
      <CardContent className="pt-6">
        {error && (
          <Alert variant="destructive" className="mb-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}
        <div className="mb-4 rounded-xl bg-muted/50 p-3 text-sm leading-relaxed">
          با پذیرش دعوت‌نامه، حساب کاربری سازمانی شما ساخته می‌شود. این پیوند یک‌بار مصرف است و
          پس از مدت تعیین‌شده منقضی می‌شود.
        </div>
        <form onSubmit={submit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="inv-pass">تعیین رمز عبور (حداقل ۱۰ نویسه، شامل حرف و عدد)</Label>
            <Input
              id="inv-pass"
              type="password"
              autoComplete="new-password"
              required
              minLength={10}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={!token}
            />
          </div>
          <Button type="submit" className="w-full" disabled={pending || !token}>
            {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserCheck className="h-4 w-4" />}
            پذیرش دعوت‌نامه و ساخت حساب
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
