import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { RolesPanel } from "@/components/nec/users/roles-panel";

export const metadata: Metadata = { title: "نقش‌ها و مجوزها" };

export default async function RolesPage() {
  await requirePermissionPage("office", "/office/roles", "user.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">نقش‌ها و مجوزها</h1>
        <p className="text-sm text-muted-foreground">
          کاتالوگ نقش‌ها و مجوزهای مؤثر هر نقش (منبع حقیقت: جدول‌های RBAC در پایگاه داده)
        </p>
      </div>
      <RolesPanel />
    </div>
  );
}
