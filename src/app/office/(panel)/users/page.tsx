import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { UsersTable } from "@/components/nec/users/users-table";

export const metadata: Metadata = { title: "کاربران" };

export default async function OfficeUsersPage() {
  const actor = await requirePermissionPage("office", "/office/users", "user.view");
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold">کاربران</h1>
          <p className="text-sm text-muted-foreground">
            هویت‌ها، نقش‌ها و وضعیت دسترسی — ویرایش نقش‌ها فقط با مجوز «user.manage»
          </p>
        </div>
      </div>
      <UsersTable canManage={actor.permissions.has("user.manage")} />
    </div>
  );
}
