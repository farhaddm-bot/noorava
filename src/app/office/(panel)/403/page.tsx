import Link from "next/link";
import { BrandMark } from "@/components/nec/brand";

export default function OfficeForbiddenPage() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4">
      <p className="text-4xl font-extrabold text-state-danger">۴۰۳</p>
      <h1 className="text-lg font-bold">دسترسی به این بخش مجاز نیست</h1>
      <p className="max-w-md text-center text-sm text-muted-foreground">
        نقش شما مجوز مشاهده این صفحه را ندارد. این تلاش با جزئیات کامل در سجل حسابرسی ثبت شد.
        در صورت نیاز، از مدیر ارشد سیستم درخواست مجوز کنید.
      </p>
      <div className="flex gap-3 text-sm">
        <Link href="/office" className="text-primary hover:underline">بازگشت به پیشخوان</Link>
      </div>
      <span className="sr-only"><BrandMark /></span>
    </div>
  );
}
