import type { Metadata } from "next";
import { requireActorPage } from "@/lib/auth/guards";
import { ProducerGlassDashboard } from "@/components/nec/account/producer-glass-dashboard";

export const metadata: Metadata = { title: "پرتال تولیدگر" };

export default async function ProducerPortalPage() {
  await requireActorPage("public", "/account/producer");
  return <ProducerGlassDashboard />;
}
