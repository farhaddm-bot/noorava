"use client";

// S7-UX: account portal error boundary — Persian RTL, with retry.
import { useEffect } from "react";

export default function AccountError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[account-route-error]", error.message);
  }, [error]);
  return (
    <div dir="rtl" className="flex min-h-[60vh] flex-col items-center justify-center gap-4 p-8 text-center">
      <div className="text-4xl">⚠️</div>
      <h1 className="text-lg font-bold text-slate-800">خطا در بارگذاری حساب کاربری</h1>
      <p className="max-w-md text-sm leading-6 text-slate-600">
        مشکلی پیش آمد. دوباره تلاش کنید یا به صفحهٔ اصلی بازگردید.
      </p>
      <div className="flex gap-3">
        <button onClick={reset} className="rounded-xl bg-teal-700 px-5 py-2 text-sm font-bold text-white hover:bg-teal-800">
          تلاش دوباره
        </button>
        <a href="/account" className="rounded-xl border border-slate-300 px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          نمای کلی حساب
        </a>
      </div>
    </div>
  );
}
