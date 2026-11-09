import type { Metadata } from "next";
import { requireActorPage } from "@/lib/auth/guards";
import { ProducerPortalPanel } from "@/components/nec/account/producer-portal-panel";

export const metadata: Metadata = { title: "پرتال تولیدگر" };

export default async function ProducerPortalPage() {
  await requireActorPage("public", "/account/producer");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">پرتال تولیدگر</h1>
        <p className="text-sm text-muted-foreground">
          تکالیف تولید، محصولات، درآمدها و تسویه‌های شما — فقط سوابق خودتان.
        </p>
      </div>
      <ProducerPortalPanel />
    </div>
  );
}
