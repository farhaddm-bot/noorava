import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { CreateUserForm } from "@/components/nec/users/create-user-form";

export const metadata: Metadata = { title: "کاربر جدید" };

export default async function NewUserPage() {
  await requirePermissionPage("office", "/office/users/new", "user.manage");
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <h1 className="text-xl font-extrabold">ایجاد کاربر سازمانی</h1>
      <CreateUserForm />
    </div>
  );
}
