import type { Metadata } from "next";
import { requireActorPage } from "@/lib/auth/guards";
import { SponsorPortalPanel } from "@/components/nec/account/sponsor-portal-panel";

export const metadata: Metadata = { title: "پرتال حامی سازمانی" };

export default async function AccountSponsorshipPage() {
  await requireActorPage("public", "/account/sponsorship");
  return <SponsorPortalPanel />;
}
