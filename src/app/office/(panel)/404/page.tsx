import Link from "next/link";

export default function OfficeNotFoundPage() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4">
      <p className="text-4xl font-extrabold text-muted-foreground">۴۰۴</p>
      <h1 className="text-lg font-bold">صفحه مورد نظر در پنل سازمانی یافت نشد</h1>
      <p className="text-sm text-muted-foreground">ممکن است نشانی اشتباه باشد یا ماژول مربوطه هنوز فعال نشده باشد.</p>
      <Link href="/office" className="text-sm text-primary hover:underline">بازگشت به پیشخوان</Link>
    </div>
  );
}
