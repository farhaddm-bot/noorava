import Link from "next/link";

// S7-UX: Persian 404 inside the office panel.
export default function OfficeNotFound() {
  return (
    <div dir="rtl" className="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-8 text-center">
      <div className="text-5xl font-black text-teal-700">۴۰۴</div>
      <h1 className="text-lg font-bold text-slate-800">این بخش در پنل سازمانی وجود ندارد</h1>
      <p className="text-sm text-slate-600">نشانی واردشده نامعتبر است یا دسترسی لازم را ندارید.</p>
      <Link href="/office" className="rounded-xl bg-teal-700 px-5 py-2 text-sm font-bold text-white hover:bg-teal-800">
        بازگشت به داشبورد
      </Link>
    </div>
  );
}
