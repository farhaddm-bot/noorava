import { Suspense } from "react";
import type { Metadata } from "next";
import { AuthShell } from "@/components/nec/auth/auth-shell";
import { LoginForm } from "@/components/nec/auth/login-form";
import { requireGuestPage } from "@/lib/auth/guards";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "ورود به پرتال عمومی" };

export default async function LoginPage() {
  await requireGuestPage("public");
  return (
    <AuthShell title="ورود به پرتال عمومی" subtitle="خیرین، مشتریان و همراهان نور">
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <LoginForm />
      </Suspense>
    </AuthShell>
  );
}
