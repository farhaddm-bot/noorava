import type { Metadata } from "next";
import { requireActorPage } from "@/lib/auth/guards";
import { SecurityPanel } from "@/components/nec/account/security-panel";

export const metadata: Metadata = { title: "امنیت پنل سازمانی" };

export default async function OfficeSecurityPage() {
  await requireActorPage("office", "/office/security");
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-xl font-extrabold">امنیت و نشست‌ها</h1>
      <SecurityPanel portal="office" />
    </div>
  );
}
