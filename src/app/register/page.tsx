import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthShell } from "@/components/nec/auth/auth-shell";
import { RegisterForm } from "@/components/nec/auth/register-form";
import { requireGuestPage } from "@/lib/auth/guards";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "ثبت‌نام" };

export default async function RegisterPage() {
  await requireGuestPage("public");
  return (
    <AuthShell
      title="ساخت حساب کاربری"
      subtitle="یک هویت واحد برای همه نقش‌ها: خیر، مشتری، همراه نور"
      maxWidth="max-w-lg"
    >
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <RegisterForm />
      </Suspense>
    </AuthShell>
  );
}
