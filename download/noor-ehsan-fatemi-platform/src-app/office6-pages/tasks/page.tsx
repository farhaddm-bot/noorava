import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { TasksConsole } from "@/components/nec/office6/tasks-console";

export const metadata: Metadata = { title: "وظایف" };

/** Task & workflow console (STAGE 6 §3) — `task.view`. */
export default async function TasksPage() {
  const actor = await requirePermissionPage("office", "/office/tasks", "task.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">مدیریت وظایف و گردش کار</h1>
        <p className="text-sm text-muted-foreground">
          وظایف داخلی متصل به پرونده‌های حمایتی، تأییدهای مالی، سفارش‌ها، کمپین‌ها و عملیات داخلی — با یادآور، ارتقاء معوق‌ها و سجل کامل.
        </p>
      </div>
      <TasksConsole canCreate={actor.permissions.has("task.create")} canRunners={actor.permissions.has("monitor.job.run")} />
    </div>
  );
}
