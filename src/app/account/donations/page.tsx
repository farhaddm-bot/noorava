import type { Metadata } from "next";
import { requireActorPage } from "@/lib/auth/guards";
import { DonorPortalPanel } from "@/components/nec/account/donor-portal-panel";

export const metadata: Metadata = { title: "کمک‌های من" };

export default async function AccountDonationsPage() {
  await requireActorPage("public", "/account/donations");
  return <DonorPortalPanel />;
}
