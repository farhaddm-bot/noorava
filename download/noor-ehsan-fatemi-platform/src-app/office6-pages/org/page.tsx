import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { OrgConsole } from "@/components/nec/office6/org-console";

export const metadata: Metadata = { title: "ساختار سازمانی" };

/** Organization console (STAGE 6 §1) — `org.view`. */
export default async function OrgPage() {
  const actor = await requirePermissionPage("office", "/office/org", "org.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">ساختار سازمانی</h1>
        <p className="text-sm text-muted-foreground">
          نقاط حضور، تیم‌ها، پست‌های سازمانی، مقررات نسخه‌بندی‌شده و چارت گزارش‌دهی — داده‌ها برای گسترش آینده به چند موقعیت طراحی شده‌اند بدون چندمستأجری غیرضروری.
        </p>
      </div>
      <OrgConsole canManage={{
        locations: actor.permissions.has("org.location.manage"),
        teams: actor.permissions.has("org.team.manage"),
        positions: actor.permissions.has("org.position.manage"),
        policies: actor.permissions.has("org.policy.manage"),
      }} />
    </div>
  );
}
