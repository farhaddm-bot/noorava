import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { TransparencyConsole } from "@/components/nec/finance/transparency-console";

export const metadata: Metadata = { title: "شفافیت مالی" };

/** Transparency pipeline (STAGE 5 §9). */
export default async function TransparencyPage() {
  await requirePermissionPage("office", "/office/transparency", "transparency.manage");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">پایپ‌لاین شفافیت مالی</h1>
        <p className="text-sm text-muted-foreground">نسخه‌سازی با نگهداشت تاریخچه: اعتبارسنجی، بازبینی، تأیید مدیرعامل، انتشار — فقط دادهٔ تجمیعی مصوب عمومی می‌شود.</p>
      </div>
      <TransparencyConsole />
    </div>
  );
}
