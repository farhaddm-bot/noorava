import type { Metadata } from "next";
import { requireActorPage } from "@/lib/auth/guards";
import { RecurringPortalPanel } from "@/components/nec/account/recurring-portal-panel";

export const metadata: Metadata = { title: "کمک مستمر من" };

export default async function AccountRecurringPage() {
  await requireActorPage("public", "/account/recurring");
  return <RecurringPortalPanel />;
}
