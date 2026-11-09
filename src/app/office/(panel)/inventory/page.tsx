import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { InventoryPanel } from "@/components/nec/shop/inventory-panel";

export const metadata: Metadata = { title: "انبار" };

export default async function InventoryPage() {
  const actor = await requirePermissionPage("office", "/office/inventory", "inventory.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">انبار و گردش کالا</h1>
        <p className="text-sm text-muted-foreground">
          موجودی با دفتر گردش append-only؛ مانفی منفی بدون مجوز صریح غیرممکن است.
        </p>
      </div>
      <InventoryPanel perms={{ receipt: actor.permissions.has("inventory.receipt"), issue: actor.permissions.has("inventory.issue"), adjust: actor.permissions.has("inventory.adjust"), transfer: actor.permissions.has("inventory.transfer") }} />
    </div>
  );
}
