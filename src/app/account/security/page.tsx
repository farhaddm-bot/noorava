import type { Metadata } from "next";
import { requireActorPage } from "@/lib/auth/guards";
import { SecurityPanel } from "@/components/nec/account/security-panel";

export const metadata: Metadata = { title: "امنیت حساب" };

export default async function AccountSecurityPage() {
  await requireActorPage("public", "/account/security");
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-xl font-extrabold">امنیت حساب</h1>
      <SecurityPanel portal="public" />
    </div>
  );
}
