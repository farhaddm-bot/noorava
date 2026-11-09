import type { Metadata } from "next";
import { AuthShell } from "@/components/nec/auth/auth-shell";
import { ForgotPasswordForm } from "@/components/nec/auth/reset-forms";

export const metadata: Metadata = { title: "بازیابی رمز عبور" };

export default function ForgotPasswordPage() {
  return (
    <AuthShell title="بازیابی رمز عبور" subtitle="پیوند بازیابی برای حساب شما صادر می‌شود">
      <ForgotPasswordForm />
    </AuthShell>
  );
}
