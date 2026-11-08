import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { InvitationsPanel } from "@/components/nec/users/invitations-panel";

export const metadata: Metadata = { title: "دعوت‌نامه‌های کارکنان" };

export default async function InvitationsPage() {
  await requirePermissionPage("office", "/office/invitations", "user.manage");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">دعوت‌نامه‌های کارکنان</h1>
        <p className="text-sm text-muted-foreground">
          دعوت امن کارکنان: پیوند یک‌بار مصرف با انقضا — حساب و عضویت سازمانی هنگام پذیرش ساخته می‌شود.
        </p>
      </div>
      <InvitationsPanel />
    </div>
  );
}
