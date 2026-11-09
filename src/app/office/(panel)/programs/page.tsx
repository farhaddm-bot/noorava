import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { ProgramsPanel } from "@/components/nec/programs/programs-panel";

export const metadata: Metadata = { title: "برنامه‌های توانمندسازی" };

export default async function ProgramsPage() {
  const actor = await requirePermissionPage("office", "/office/programs", "program.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">برنامه‌های توانمندسازی</h1>
        <p className="text-sm text-muted-foreground">
          برنامه‌های مهارت‌آموزی و اشتغال‌محور همراهان نور — از آموزش حرفه‌ای تا توسعه کسب‌وکار.
        </p>
      </div>
      <ProgramsPanel canManage={actor.permissions.has("program.manage")} />
    </div>
  );
}
