import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { CommunicationConsole } from "@/components/nec/office6/communication-console";

export const metadata: Metadata = { title: "مرکز ارتباطات" };

/** Communication center (STAGE 6 §6) — gated per capability. */
export default async function CommunicationPage() {
  const actor = await requirePermissionPage("office", "/office/communication", "notification.send");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">مرکز ارتباطات</h1>
        <p className="text-sm text-muted-foreground">
          قالب‌های پیامک/ایمیل/اعلان، اطلاعیه‌های داخلی، تاریخچه و وضعیت تحویل و ترجیحات اعلان — با لایهٔ انتزاع سرویس‌دهنده.
        </p>
      </div>
      <CommunicationConsole
        canTemplates={actor.permissions.has("notification.template.manage")}
        canAnnounce={actor.permissions.has("announcement.manage")}
        canHistory={actor.permissions.has("message.history.view")}
      />
    </div>
  );
}
