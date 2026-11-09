import type { Metadata } from "next";
import { publicFaqs } from "@/modules/cms/public-cms.service";

// S7-C1: FAQ answers are CMS-managed — serve fresh after publish.
export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "پرسش‌های متداول | نور احسان فاطمی" };

/** Public FAQ — active entries only. */
export default async function FaqPage() {
  const rows = await publicFaqs();
  return (
    <div dir="rtl" className="mx-auto min-h-screen max-w-3xl px-4 py-10">
      <h1 className="mb-6 text-2xl font-extrabold">پرسش‌های متداول</h1>
      <div className="space-y-3">
        {rows.map((f, i) => (
          <div key={i} className="rounded-xl border p-4">
            <h2 className="font-extrabold text-teal-900">{f.questionFa}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{f.answerFa}</p>
          </div>
        ))}
        {rows.length === 0 && <p className="text-sm text-muted-foreground">پرسشی ثبت نشده است.</p>}
      </div>
    </div>
  );
}
