import Link from "next/link";

// S7-UX: Persian 404 page (Next default is English and breaks the language invariant).
export default function NotFound() {
  return (
    <div dir="rtl" className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <div className="text-5xl font-black text-teal-700">۴۰۴</div>
      <h1 className="text-lg font-bold text-slate-800">صفحهٔ موردنظر پیدا نشد</h1>
      <p className="text-sm leading-6 text-slate-600">نشانی واردشده وجود ندارد یا جابه‌جا شده است.</p>
      <Link href="/" className="rounded-xl bg-teal-700 px-5 py-2 text-sm font-bold text-white hover:bg-teal-800">
        بازگشت به صفحهٔ اصلی
      </Link>
    </div>
  );
}
