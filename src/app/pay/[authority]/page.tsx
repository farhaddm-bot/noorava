import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { formatMoney } from "@/lib/money";
import { SandboxGatewayButtons } from "@/components/nec/donations/sandbox-gateway-buttons";

export const metadata: Metadata = { title: "درگاه پرداخت آزمایشی — بانک آینده‌نگر" };
export const dynamic = "force-dynamic";

/**
 * Sandbox hosted payment page — mimics an Iranian PSP checkout. The buttons
 * call the sandbox harness endpoint, which SIGNS a callback and runs the same
 * server-side verification pipeline as a real gateway (D-018/D-020).
 * Subject-aware: donations (Stage 3) and shop orders (Stage 4).
 */
export default async function PayPage({ params }: { params: Promise<{ authority: string }> }) {
  const { authority } = await params;
  const tx = await db.paymentTransaction.findUnique({
    where: { authority },
    include: {
      donation: { select: { donationNo: true, status: true } },
      order: { select: { orderNo: true, status: true } },
    },
  });
  if (!tx || tx.gateway !== "nec_sandbox") notFound();

  const expired = tx.expiresAt < new Date() || !["initiated", "redirected"].includes(tx.status);
  const subjectNo = tx.subjectType === "order" ? tx.order?.orderNo : tx.donation?.donationNo;
  const subjectLabel = tx.subjectType === "order" ? "شماره سفارش خرید" : "شماره کمک";

  return (
    <main className="flex min-h-screen items-center justify-center bg-gradient-to-b from-teal-950 to-slate-900 p-4" dir="rtl">
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="bg-teal-800 px-6 py-4 text-white">
          <p className="text-sm opacity-80">درگاه پرداخت اینترنتی</p>
          <p className="text-lg font-extrabold">بانک آینده‌نگر <span className="text-xs font-normal opacity-75">(محیط آزمایشی)</span></p>
        </div>
        <div className="space-y-4 p-6 text-slate-800">
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-500">پذیرنده</span>
            <span className="font-bold">موسسه خیریه نور احسان فاطمی</span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-slate-500">{subjectLabel}</span>
            <span className="ltr-iso font-medium">{subjectNo ?? "—"}</span>
          </div>
          <div className="flex items-center justify-between rounded-xl bg-teal-50 px-4 py-3">
            <span className="text-sm text-slate-500">مبلغ قابل پرداخت</span>
            <span className="text-lg font-extrabold text-teal-800">{formatMoney(tx.amountToman)}</span>
          </div>

          {expired ? (
            <div className="rounded-xl bg-red-50 p-4 text-center text-sm text-red-700">
              این تراکنش منقضی یا نهایی شده است. لطفاً از نو تلاش کنید.
            </div>
          ) : (
            <SandboxGatewayButtons authority={authority} />
          )}

          <p className="text-center text-[10px] leading-relaxed text-slate-400">
            این صفحه بخشی از محیط آزمایشی پلتفرم است و هیچ پول واقعی جابه‌جا نمی‌شود.
            پس از انتخاب نتیجه، بازگشت امضاشده به خیریه انجام و تنها پاسخِ صحت‌سنجی‌شدهٔ سرور ملاک ثبت نهایی است.
          </p>
        </div>
      </div>
    </main>
  );
}
