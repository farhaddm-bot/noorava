"use client";

// S7-UX: route-level error boundary — Persian RTL fallback instead of Next's
// default English crash screen. Includes a retry for transient failures.
import { useEffect } from "react";

export default function PublicError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[public-route-error]", error.message);
  }, [error]);
  return (
    <div dir="rtl" className="mx-auto flex min-h-[60vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
      <div className="text-4xl">⚠️</div>
      <h1 className="text-lg font-bold text-slate-800">مشکلی در نمایش این صفحه پیش آمد</h1>
      <p className="text-sm leading-6 text-slate-600">
        خطای غیرمنتظره‌ای رخ داد. می‌توانید دوباره تلاش کنید یا به صفحهٔ اصلی بازگردید.
        {error.digest ? <span className="mt-2 block text-xs text-slate-400">کد خطا: <span className="ltr-iso">{error.digest}</span></span> : null}
      </p>
      <div className="flex gap-3">
        <button onClick={reset} className="rounded-xl bg-teal-700 px-5 py-2 text-sm font-bold text-white hover:bg-teal-800">
          تلاش دوباره
        </button>
        <a href="/" className="rounded-xl border border-slate-300 px-5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          صفحهٔ اصلی
        </a>
      </div>
    </div>
  );
}
