"use client";

// S7-UX: office panel error boundary — Persian RTL, with retry.
import { useEffect } from "react";

export default function OfficeError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[office-route-error]", error.message);
  }, [error]);
  return (
    <div dir="rtl" className="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-8 text-center">
      <div className="text-4xl">⚠️</div>
      <h1 className="text-lg font-bold text-slate-800">خطا در بارگذاری بخش سازمانی</h1>
      <p className="max-w-md text-sm leading-6 text-slate-600">
        مشکلی در دریافت اطلاعات پیش آمد. دوباره تلاش کنید؛ اگر خطا تکرار شد با مدیر سیستم تماس بگیرید.
        {error.digest ? <span className="mt-2 block text-xs text-slate-400">کد خطا: <span className="ltr-iso">{error.digest}</span></span> : null}
      </p>
      <div className="flex gap-3">
        <button onClick={reset} className="rounded-xl bg-teal-700 px-5 py-2 text-sm font-bold text-white hover:bg-teal-800">
          تلاش دوباره
        </button>
        <a href="/office" className="rounded-xl border border-slate-300 px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          داشبورد سازمانی
        </a>
      </div>
    </div>
  );
}
