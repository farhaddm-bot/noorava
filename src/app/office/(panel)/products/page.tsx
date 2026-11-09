import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { ProductsPanel } from "@/components/nec/shop/products-panel";

export const metadata: Metadata = { title: "محصولات" };

export default async function ProductsPage() {
  const actor = await requirePermissionPage("office", "/office/products", "product.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">کاتالوگ محصولات</h1>
        <p className="text-sm text-muted-foreground">
          محصولات دست‌ساز همراهان نور — انتشار با تفکیک وظایف (آخرین ویرایشگر مجاز به انتشار نیست).
        </p>
      </div>
      <ProductsPanel perms={{ create: actor.permissions.has("product.create"), update: actor.permissions.has("product.update"), publish: actor.permissions.has("product.publish"), archive: actor.permissions.has("product.archive"), categoryManage: actor.permissions.has("category.manage") }} />
    </div>
  );
}
