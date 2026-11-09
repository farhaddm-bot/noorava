import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { ProductDetailPanel } from "@/components/nec/shop/product-detail-panel";

export const metadata: Metadata = { title: "ویرایش محصول" };

export default async function ProductDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requirePermissionPage("office", `/office/products/${id}`, "product.view");
  return (
    <ProductDetailPanel
      productId={id}
      perms={{ update: actor.permissions.has("product.update"), publish: actor.permissions.has("product.publish"), archive: actor.permissions.has("product.archive") }}
    />
  );
}
