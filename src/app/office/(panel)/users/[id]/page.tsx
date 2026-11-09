import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { UserDetailPanel } from "@/components/nec/users/user-detail-panel";

export const metadata: Metadata = { title: "جزئیات کاربر" };

export default async function UserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const actor = await requirePermissionPage("office", `/office/users/${id}`, "user.view");
  return (
    <div className="space-y-6">
      <UserDetailPanel userId={id} canManage={actor.permissions.has("user.manage")} />
    </div>
  );
}
