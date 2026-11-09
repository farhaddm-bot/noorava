import { ResetPasswordForm } from "@/components/nec/auth/reset-forms";
import { AuthShell } from "@/components/nec/auth/auth-shell";

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>;
}) {
  const { token } = await searchParams;
  return (
    <AuthShell title="تعیین رمز عبور جدید" subtitle="این پیوند یک‌بار مصرف است">
      <ResetPasswordForm token={token ?? ""} />
    </AuthShell>
  );
}
