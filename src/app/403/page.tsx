import Link from "next/link";
import { BrandMark } from "@/components/nec/brand";

export default function ForbiddenPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 bg-brand-surface px-4">
      <BrandMark />
      <div className="rounded-2xl border bg-card p-8 text-center shadow-sm">
        <p className="text-4xl font-extrabold text-state-danger">۴۰۳</p>
        <h1 className="mt-2 text-lg font-bold">دسترسی غیرمجاز</h1>
        <p className="mt-1 max-w-md text-sm text-muted-foreground">
          شما اجازه دسترسی به این بخش را ندارید. این تلاش در سجل حسابرسی ثبت می‌شود.
        </p>
        <div className="mt-4 flex items-center justify-center gap-3 text-sm">
          <Link href="/account" className="text-primary hover:underline">
            پرتال عمومی
          </Link>
          <span className="text-border">|</span>
          <Link href="/" className="text-primary hover:underline">
            صفحه اصلی سایت
          </Link>
        </div>
      </div>
    </main>
  );
}
