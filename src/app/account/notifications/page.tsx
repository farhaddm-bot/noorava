import type { Metadata } from "next";
import { requireActorPage } from "@/lib/auth/guards";
import { NotificationList } from "@/components/nec/account/notification-list";

export const metadata: Metadata = { title: "اعلان‌ها" };

export default async function AccountNotificationsPage() {
  await requireActorPage("public", "/account/notifications");
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-xl font-extrabold">اعلان‌ها</h1>
      <NotificationList portal="public" />
    </div>
  );
}
