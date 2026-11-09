import type { Metadata } from "next";
import { requirePermissionPage } from "@/lib/auth/guards";
import { ContentConsole } from "@/components/nec/office6/content-console";

export const metadata: Metadata = { title: "مدیریت محتوا" };

/** CMS console (STAGE 6 §5) — `content.view`. */
export default async function ContentPage() {
  const actor = await requirePermissionPage("office", "/office/content", "content.view");
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-extrabold">مدیریت محتوای سایت عمومی</h1>
        <p className="text-sm text-muted-foreground">
          صفحات، مقالات، اخبار، روایت‌های موفقیت، پرسش‌های متداول، بنرها، نظرها و منوها — با گردش کار پیش‌نویس تا بایگانی و تفکیک وظایف انتشار.
        </p>
      </div>
      <ContentConsole perms={{
        create: actor.permissions.has("content.create"),
        update: actor.permissions.has("content.update"),
        review: actor.permissions.has("content.review"),
        publish: actor.permissions.has("content.publish"),
        archive: actor.permissions.has("content.archive"),
        faq: actor.permissions.has("faq.manage"),
        banner: actor.permissions.has("content.banner.manage"),
        testimonial: actor.permissions.has("content.testimonial.manage"),
        menu: actor.permissions.has("content.menu.manage"),
        sweep: actor.permissions.has("content.review") || actor.permissions.has("monitor.job.run"),
      }} />
    </div>
  );
}
