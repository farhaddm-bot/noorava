"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, ensureCsrf, ApiClientError } from "@/lib/client/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Loader2, UserPlus } from "lucide-react";

const KINDS = [
  { value: "DONOR", label: "خیر", hint: "کمک مالی و مشارکت در کمپین‌ها" },
  { value: "CUSTOMER", label: "مشتری", hint: "خرید از فروشگاه محصولات همراهان نور" },
  { value: "BENEFICIARY", label: "همراه نور", hint: "پیگیری وضعیت پرونده حمایتی" },
] as const;

/** Public registration — one identity, multiple future roles. */
export function RegisterForm() {
  const router = useRouter();
  const [form, setForm] = useState({
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    password: "",
  });
  const [kind, setKind] = useState<string>("DONOR");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [done, setDone] = useState(false);

  function set<K extends keyof typeof form>(key: K, value: string) {
    setForm((f) => ({ ...f, [key]: value }));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);
    try {
      await ensureCsrf();
      await apiFetch("/api/v1/auth/register", {
        method: "POST",
        body: { ...form, phone: form.phone || undefined, accountKind: kind },
      });
      setDone(true);
      setTimeout(() => {
        router.push("/login");
        router.refresh();
      }, 1800);
    } catch (err) {
      setError(err instanceof ApiClientError ? err.userMessage : "خطای غیرمنتظره رخ داد.");
    } finally {
      setPending(false);
    }
  }

  if (done) {
    return (
      <Alert className="border-state-success/40 bg-state-success/5">
        <AlertDescription className="text-center">
          حساب شما ساخته شد ✅ حالا می‌توانید وارد شوید. (پیوند تأیید ایمیل در حالت فعلی کنسولی است.)
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="firstName">نام</Label>
          <Input id="firstName" required minLength={2} value={form.firstName} onChange={(e) => set("firstName", e.target.value)} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="lastName">نام خانوادگی</Label>
          <Input id="lastName" required minLength={2} value={form.lastName} onChange={(e) => set("lastName", e.target.value)} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="email">ایمیل</Label>
        <Input id="email" dir="ltr" className="text-left" type="email" required value={form.email} onChange={(e) => set("email", e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="phone">شماره موبایل (اختیاری)</Label>
        <Input id="phone" dir="ltr" className="text-left" inputMode="numeric" placeholder="09xxxxxxxxx" value={form.phone} onChange={(e) => set("phone", e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password">رمز عبور (حداقل ۱۰ نویسه، شامل حرف و عدد)</Label>
        <Input id="password" type="password" autoComplete="new-password" required minLength={10} value={form.password} onChange={(e) => set("password", e.target.value)} />
      </div>
      <div className="space-y-2">
        <Label>نوع حساب</Label>
        <RadioGroup value={kind} onValueChange={setKind} className="grid gap-2 sm:grid-cols-3">
          {KINDS.map((k) => (
            <Label
              key={k.value}
              htmlFor={`kind-${k.value}`}
              className={`flex cursor-pointer flex-col gap-0.5 rounded-xl border p-3 transition-colors ${
                kind === k.value ? "border-primary bg-secondary" : "hover:bg-muted/50"
              }`}
            >
              <div className="flex items-center gap-2">
                <RadioGroupItem id={`kind-${k.value}`} value={k.value} />
                <span className="font-bold">{k.label}</span>
              </div>
              <span className="text-xs text-muted-foreground">{k.hint}</span>
            </Label>
          ))}
        </RadioGroup>
      </div>
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <UserPlus className="h-4 w-4" />}
        ثبت‌نام
      </Button>
      <p className="text-center text-sm text-muted-foreground">
        قبلاً حساب دارید؟{" "}
        <a href="/login" className="text-primary hover:underline">
          ورود
        </a>
      </p>
    </form>
  );
}
