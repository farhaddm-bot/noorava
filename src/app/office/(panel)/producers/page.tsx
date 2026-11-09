import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { ProducersPanel } from "@/components/nec/producers/producers-panel";

export const metadata: Metadata = { title: "تولیدکنندگان" };

export default async function ProducersPage() {
  const actor = await requirePermissionPage("office", "/office/producers", "producer.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">تولیدکنندگان همراه</h1>
        <p className="text-sm text-muted-foreground">
          همراهان نورِ دارای توان تولید — مدیریت پروفایل، پرتال اختصاصی و سهیم‌سازی درآمد.
        </p>
      </div>
      <ProducersPanel canManage={actor.permissions.has("producer.manage")} />
    </div>
  );
}
